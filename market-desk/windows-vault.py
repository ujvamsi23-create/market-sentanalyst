"""Use current-user Windows DPAPI without launching PowerShell or a browser."""
import base64
import ctypes
import sys
from ctypes import wintypes

class Blob(ctypes.Structure):
    _fields_ = [('size', wintypes.DWORD), ('data', ctypes.POINTER(ctypes.c_ubyte))]

def transform(data, mode):
    crypto = ctypes.WinDLL('crypt32', use_last_error=True)
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    raw = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    src, dst = Blob(len(data), raw), Blob()
    ptr = ctypes.POINTER(Blob)
    if mode == 'Protect':
        fn = crypto.CryptProtectData
        fn.argtypes = [ptr, wintypes.LPCWSTR, ptr, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ptr]
    elif mode == 'Unprotect':
        fn = crypto.CryptUnprotectData
        fn.argtypes = [ptr, ctypes.c_void_p, ptr, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ptr]
    else:
        raise ValueError('Unknown vault operation')
    fn.restype = wintypes.BOOL
    if not fn(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(dst)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(dst.data, dst.size)
    finally:
        kernel.LocalFree.argtypes = [ctypes.c_void_p]
        kernel.LocalFree.restype = ctypes.c_void_p
        kernel.LocalFree(dst.data)

if __name__ == '__main__':
    sys.stdout.buffer.write(base64.b64encode(transform(base64.b64decode(sys.stdin.buffer.read(), validate=True), sys.argv[1])))
