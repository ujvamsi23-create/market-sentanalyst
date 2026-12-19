'use strict';

const data = {
  news: {
    train: [
      "Give me the latest Indian market news", "What's in the headlines on Dalal Street today?",
      "Any news on Reliance Industries today?", "What happened in the market this morning?",
      "Summarize today's stock market headlines", "News about the Nifty and Sensex",
      "Nifty news today", "What happened to the Nifty today?", "Today’s headlines on Sensex",
      "What's driving Tuesday's selloff?", "What were the big stories from NSE and BSE?",
      "Catch me up on news affecting the banking sector", "Why did the market fall today?",
      "What moved Indian equities today?", "What are the top business headlines right now?",
      "Recap the latest corporate headlines for Tata Steel", "Any headlines for the pharma sector?",
      "Which announcements moved stocks this week?", "Any breaking news on Infosys?",
      "What's the latest update from the RBI meeting?", "Show the latest headlines for Indian shares",
      "Any fresh news on ICICI Bank?", "Any recent updates or headlines for Axis Bank?",
      "What are the latest NSE filings for Reliance?", "Fresh market updates from Dalal Street"
    ],
    test: [
      "What is making news on Dalal Street?", "Any fresh headlines for HDFC Bank?",
      "Why are Indian stocks down today?", "What drove today's Sensex rally?"
    ]
  },
  quote: {
    train: [
      "What is the current share price of TCS?", "Show me the latest NSE quote for INFY",
      "What did Reliance close at?", "Current market price for SBIN",
      "How much is one share of ITC worth now?", "What is the live price of Tata Motors?",
      "Give me HDFC Bank's latest traded price", "What price is Infosys trading at?",
      "Tata Consumer stock quote please", "What is Apollo Hospitals trading at now?",
      "Get the last close and daily change for ICICI Bank", "Quote for MARUTI",
      "Where did LT finish trading today?", "Show the stock price for WIPRO",
      "How much did Asian Paints move in the last session?",
      "Pull a quote for Power Grid", "What is INDUSINDBK trading at?", "Find the NSE quote for JSWSTEEL", "Give me the dated close for ONGC",
      "Is the quote for AXISBANK stale?", "How many rupees is one SBIN share trading at?",
      "What is TCS trading at right now?", "Show me the quote for Reliance",
      "Get the live quote for SBIN", "Check the current price of ITC",
      "Check Tata Steel share price", "Check INFY quote now"
    ],
    test: [
      "Pull up the last traded price for NTPC", "What is HDFCBANK trading at right now?",
      "Show me the quote for Coal India", "What was the previous close for Bajaj Finance?"
    ]
  },
  technical: {
    train: [
      "What's TCS's 14-day RSI?", "Is Infosys above its 200-day moving average?",
      "Show me MACD for RELIANCE", "Where are support and resistance for SBI?",
      "Is this stock overbought on the daily chart?", "Check today's volume breakout on HINDUNILVR",
      "Is Tata Steel trending up on the chart?", "How does LT compare with its 50-day SMA?",
      "Find the chart trend and recent swing highs for HDFC Bank", "Any bullish candlestick pattern in ITC?",
      "Give me trend indicators for NTPC", "What is the ATR for ICICI Bank?",
      "Has MARUTI broken support?", "Compare the moving averages for AXISBANK",
      "Is SBIN oversold according to the RSI?", "Show the latest RSI reading for MARUTI",
      "Give a technical trend analysis of Indian Oil", "Mark the support levels on the ONGC chart",
      "Read the chart for Tata Power", "How strong is the current price momentum in WIPRO?",
      "Show the linear regression R2 and trend channel for TCS", "What does the MACD histogram signal for INFY?",
      "Identify swing support and resistance clusters for HDFC Bank", "Plot a trendline across recent RELIANCE closes",
      "Did ICICI Bank break above resistance on volume?", "Is NIFTY trading above its regression midline?"
    ],
    test: [
      "Does HCLTECH look oversold on RSI?", "Find price support levels for Coal India",
      "Show the moving average crossover for BEL", "What's the technical trend for Bajaj Auto?",
      "Show MACD crossover and linear regression slope for SBIN"
    ]
  },
  fundamental: {
    train: [
      "Show me the fundamentals of Reliance", "What is the P/E ratio for TCS?",
      "How profitable is Infosys based on its financial statements?", "Give me ITC's revenue and operating margin",
      "What is the debt-to-equity ratio of Tata Steel?", "How much free cash flow does HUL generate?",
      "Compare the valuation multiples of SBI and ICICI Bank", "Latest quarterly earnings for AXISBANK",
      "What's the dividend yield of Coal India?", "Review the balance sheet and revenue growth of NTPC",
      "What is the market cap and book value of MARUTI?", "Give me ROCE and ROE for LT",
      "Assess Hindalco using its earnings, leverage and valuation", "Show annual financial results for WIPRO",
      "What is TCS's return on equity?",
      "Review the valuation ratios for IOC", "Give the earnings valuation of Bharat Petroleum", "Is HDFC Bank expensive based on price to book?",
      "Show valuation ratios for Sun Pharma", "What are TCS's valuation multiples?",
      "Check operating margins and profit growth for Coal India", "What is the P/E and P/B ratio of ONGC?",
      "Score WSTCSTPAPR using Growth Vector and Trend Orbit presets",
      "Why does West Coast Paper Mills show Score unavailable 23/25 cells?",
      "Explain what happened in WSTCSTPAPR partial assessment and scorable years",
      "Generate Signal Lab preset score for TCS",
      "Test Trend Orbit strict preset on INFY",
      "Score RELIANCE across Sales Profit Margin ROCE Tax",
      "Why is KPITTECH rated Watchlist or Candidate on the screen?"
    ],
    test: [
      "Pull the annual revenue and net profit of BEL", "What are Oil India's valuation ratios?",
      "How leveraged is the balance sheet of JSW Steel?", "Review the latest reported earnings of SUNPHARMA",
      "Generate the Growth Vector score and explain what happened for WSTCSTPAPR"
    ]
  },
  education: {
    train: [
      "What is a stop loss order?", "Explain the difference between investing and trading",
      "How does a cash-secured put work?", "What does a P/E ratio tell an investor?",
      "Explain how a covered call works in India", "What does RSI mean and how is it interpreted?",
      "What is the difference between a market order and a limit order?", "How do shares get listed on the NSE?",
      "Explain what an expense ratio means", "What is the meaning of market capitalization?",
      "What do I need to understand about options expiry settlement?", "Explain how a stock split works",
      "Why do investors use diversification?", "What is the concept of tracking error?",
      "How does a stock price get determined?", "Explain the meaning of a bond yield",
      "What do Nifty and Sensex mean?", "What is a mutual fund and how does it work?",
      "Define intraday trading in simple terms", "What is meant by a futures contract?",
      "Explain how passive funds copy their benchmark",
      "What is a SIP and how does it work?", "What is SIP investing?", "Explain how CAGR differs from simple returns", "Explain why index trackers can deviate from a benchmark",
      "How does an iron condor target 2 percent monthly income?", "Explain how a bull put spread works for income setups",
      "How does Signal Lab Growth Vector score companies from presets?", "Why do negative baselines make cells N/A in Growth Vector?",
      "When should I adjust or roll a bear call spread?", "What is probability of profit POP and how are OI walls used?"
    ],
    test: [
      "Explain the difference between enterprise value and market capitalization", "How does a trailing stop work?",
      "What does open interest mean in options?", "Explain how an index fund tracks a benchmark",
      "How do covered calls and collars protect equity downside?",
      "How does Trend Orbit Moderate differ from Strict sensitivity?"
    ]
  },
  math: {
    train: [
      "Calculate the CAGR from ₹1 lakh to ₹2 lakh over 5 years", "What is 15% of ₹80,000?",
      "Work out the monthly EMI for a ₹30 lakh loan at 8.5% over 20 years",
      "If I buy 50 shares at Rs 500 and sell at 540 what is my profit?",
      "Compute the break-even price on a call with strike 25000 and premium 150",
      "Calculate the future value of a monthly SIP of ₹5000 over 10 years at 10%",
      "Find the percentage change from 250 to 300", "How much interest will ₹1 lakh earn at 7% in 2 years?",
      "Calculate my return if I invest 50000 and receive 60000 after three years",
      "What is the expected return if a stock rises 20% with 60% probability?",
      "Compute the weighted average cost for 10 shares at 100 and 20 shares at 130",
      "Calculate total repayments and interest at 9 percent", "What is 2000 minus 15 times 50?",
      "A ₹2000 dividend on an investment of ₹1 lakh equals what percentage?",
      "What is my position value for 25 shares at 120.50?", "Calculate risk reward for entry 120 stop 110 target 145",
      "1200 + 349 * 2", "Find the discounted cash flow of 100 in one year at 8%"
    ],
    test: [
      "Calculate the monthly payment on 600000 rupees over 7 years at 9.5%",
      "I entered at 200 and exited at 225. What percentage did I earn?",
      "What is the CAGR of 200000 in five years from a starting amount of 110000?",
      "75 shares at ₹120 each cost how much in total?"
    ]
  },
  macro: {
    train: [
      "How does RBI's repo rate affect Indian markets?", "What are India's latest inflation and GDP figures?",
      "What does tighter monetary policy mean for Indian bond yields?", "Show India's CPI inflation trend",
      "What is the outlook for USD INR and crude oil?", "How does a rising US dollar affect foreign flows into India?",
      "Why do changes in crude oil prices matter for the rupee?", "What does India's current account deficit imply?",
      "Show RBI repo rate and the India 10-year bond yield", "How could a Fed rate cut affect India?",
      "Are FIIs selling Indian equities as rates rise?", "What's the data on India's GDP growth and fiscal deficit?",
      "Is the rupee strengthening against the dollar?", "How does an increase in inflation affect equities?",
      "Discuss the macro outlook and interest rates", "What is the RBI policy rate now?",
      "Are FII and DII cash flows net positive this week?", "How does institutional buying support Indian equities?"
    ],
    test: [
      "How do falling yields affect the Indian bond market?", "Give me the rupee-dollar exchange rate and oil outlook",
      "How is Indian consumer price inflation trending?", "What is the current Indian monetary policy stance?"
    ]
  },
  fund: {
    train: [
      "What is the latest NAV for HDFC Nifty 50 Index Fund?", "Compare these two mutual funds by expense ratio",
      "Find an Indian passive fund with low tracking error", "Show me the NAV history of scheme 119018",
      "Compare the direct growth schemes of SBI and UTI", "Find an ETF that tracks the Nifty Next 50",
      "How has the Parag Parikh Flexi Cap Fund performed?", "Show the returns for ICICI Prudential Liquid Fund",
      "Which index funds have a low expense ratio?", "Look up scheme 118955 in AMFI",
      "Compare Nippon India ETF Nifty BeES and UTI Nifty 50 Index Fund", "Screen mutual funds by AUM and tracking difference",
      "Find the most recent NAV for a direct plan", "What category is the Mirae Asset Large Cap Fund?",
      "Which fund tracks the Nifty 500?",
      "Which AMFI schemes track the Nifty 200 Momentum index?", "Find passively managed schemes that track the Sensex", "Show me the NAV and benchmark of an ELSS fund"
    ],
    test: [
      "Pull the recent NAV of Axis Bluechip Direct Growth", "Find schemes that track the Nifty Midcap 150",
      "Compare two passive mutual funds by tracking difference", "How has the DSP ELSS Tax Saver Fund performed?"
    ]
  },
  index: {
    train: [
      "What level is Nifty 50 trading at?", "Show me the latest Sensex level",
      "What did Bank Nifty close at today?", "How is the Nifty Midcap 100 index performing?",
      "Give me the levels of NSE benchmark indices", "Compare Nifty 50 and Sensex performance",
      "Show index performance for Nifty IT", "Where did the BSE Sensex end the session?",
      "Is Nifty Bank up or down in the last session?", "What is the India VIX reading?",
      "Check the Nifty Next 50 index level", "Show the quote for Nifty 50",
      "Give me the current levels of all major Indian indices", "How many points did the Nifty gain today?",
      "What is today's Bank Nifty value?",
      "Where is the Sensex as of the last session?", "Where is the Bank Nifty right now?", "Which NSE sector index is leading today?",
      "Show NIFTY Put Call Ratio PCR and Max Pain OI walls", "Compare Bank Nifty relative spread against Nifty 50",
      "What is today's India VIX volatility regime and ATM IV?"
    ],
    test: [
      "Where is Sensex at right now?", "Show the closing level for Nifty Pharma",
      "How many points is Nifty Bank down?", "What is India's volatility index level?",
      "Where are NIFTY Call and Put OI walls and PCR today?"
    ]
  }
};

module.exports = data;
