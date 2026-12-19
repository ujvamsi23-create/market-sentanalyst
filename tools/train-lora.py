"""Optional LoRA fine-tuning script for Parallax chat datasets.

Usage (requires >= 15 GB free disk space and pip install peft datasets trl):
  python tools/train-lora.py --dataset tools/parallax-domain-train.jsonl --output ./lora-parallax
"""
import argparse
import importlib.util
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description="Fine-tune a Qwen LoRA adapter from bundled domain examples")
    parser.add_argument("--dataset", default=str(Path(__file__).with_name("parallax-domain-train.jsonl")), help="Path to JSONL training dataset")
    parser.add_argument("--model", default="Qwen/Qwen3.5-4B", help="Base Hugging Face model ID")
    parser.add_argument("--output", default="./lora-parallax", help="Output directory for LoRA adapter")
    parser.add_argument("--epochs", type=int, default=2)
    args = parser.parse_args()

    missing = [pkg for pkg in ("torch", "transformers", "peft", "datasets", "trl") if not importlib.util.find_spec(pkg)]
    if missing:
        raise SystemExit(f"Missing packages for LoRA weight training: {', '.join(missing)}. Install them on a machine with sufficient disk/GPU.")

    dataset_path = Path(args.dataset)
    if not dataset_path.exists():
        raise SystemExit(f"Dataset not found: {dataset_path}")

    from datasets import load_dataset
    from peft import LoraConfig
    from transformers import AutoModelForCausalLM, AutoTokenizer
    from trl import SFTConfig, SFTTrainer

    dataset = load_dataset("json", data_files=str(dataset_path), split="train")
    tokenizer = AutoTokenizer.from_pretrained(args.model)
    model = AutoModelForCausalLM.from_pretrained(args.model, device_map="auto")

    lora = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        task_type="CAUSAL_LM",
    )
    config = SFTConfig(
        output_dir=args.output,
        num_train_epochs=args.epochs,
        per_device_train_batch_size=1,
        gradient_accumulation_steps=4,
        learning_rate=1.5e-4,
        lr_scheduler_type="cosine",
        warmup_ratio=0.06,
        logging_steps=5,
        report_to="none",
        save_strategy="epoch",
    )
    trainer = SFTTrainer(model=model, args=config, train_dataset=dataset, processing_class=tokenizer, peft_config=lora)
    trainer.train()
    trainer.save_model(args.output)
    print(f"Saved LoRA adapter to {args.output}. Import into Ollama with `ADAPTER {args.output}` in Parallax.Modelfile.")


if __name__ == "__main__":
    main()
