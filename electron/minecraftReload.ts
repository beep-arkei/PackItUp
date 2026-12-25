import type { MinecraftReloadResult } from './types';

// Win32 constants
const INPUT_KEYBOARD = 1;
const KEYEVENTF_KEYUP = 0x0002;
const KEYEVENTF_SCANCODE = 0x0008;
const SW_RESTORE = 9;

// Hardware scan codes (US Set 1)
const SC_F3 = 0x3d;
const SC_T = 0x14;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface Win32Bindings {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  koffi: any;
  inputSize: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  EnumWindows: (cb: any, lParam: number) => number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  EnumWindowsProc: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  IsWindowVisible: (hwnd: any) => number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  GetClassNameW: (hwnd: any, buf: Uint16Array, maxCount: number) => number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  GetWindowTextW: (hwnd: any, buf: Uint16Array, maxCount: number) => number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  IsIconic: (hwnd: any) => number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ShowWindow: (hwnd: any, nCmdShow: number) => number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  SetForegroundWindow: (hwnd: any) => number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  GetForegroundWindow: () => any;
  SendInput: (cInputs: number, pInputs: unknown[], cbSize: number) => number;
  GetLastError: () => number;
}

let cachedBindings: Win32Bindings | null | undefined;

function loadWin32Bindings(): Win32Bindings | null {
  if (process.platform !== 'win32') return null;
  if (cachedBindings !== undefined) return cachedBindings;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const kernel32 = koffi.load('kernel32.dll');

    const HWND = koffi.pointer('HWND', koffi.opaque());
    const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(HWND hwnd, intptr lParam)');

    const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
      wVk: 'uint16',
      wScan: 'uint16',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr',
    });

    // Pad union to full Win32 INPUT size (MOUSEINPUT is 32 bytes on x64 -> total INPUT = 40 bytes)
    const MOUSEINPUT = koffi.struct('MOUSEINPUT', {
      dx: 'int32',
      dy: 'int32',
      mouseData: 'uint32',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr',
    });

    const INPUT_UNION = koffi.union('INPUT_UNION', {
      mi: MOUSEINPUT,
      ki: KEYBDINPUT,
    });

    const INPUT = koffi.struct('INPUT', {
      type: 'uint32',
      u: INPUT_UNION,
    });

    const inputSize = koffi.sizeof(INPUT);

    cachedBindings = {
      koffi,
      inputSize,
      EnumWindows: user32.func('bool __stdcall EnumWindows(EnumWindowsProc *lpEnumFunc, intptr lParam)'),
      EnumWindowsProc,
      IsWindowVisible: user32.func('bool __stdcall IsWindowVisible(HWND hwnd)'),
      GetClassNameW: user32.func('int __stdcall GetClassNameW(HWND hwnd, _Out_ uint16 *lpClassName, int nMaxCount)'),
      GetWindowTextW: user32.func('int __stdcall GetWindowTextW(HWND hwnd, _Out_ uint16 *lpString, int nMaxCount)'),
      IsIconic: user32.func('bool __stdcall IsIconic(HWND hwnd)'),
      ShowWindow: user32.func('bool __stdcall ShowWindow(HWND hwnd, int nCmdShow)'),
      SetForegroundWindow: user32.func('bool __stdcall SetForegroundWindow(HWND hwnd)'),
      GetForegroundWindow: user32.func('HWND __stdcall GetForegroundWindow()'),
      SendInput: user32.func('uint32 __stdcall SendInput(uint32 cInputs, INPUT *pInputs, int cbSize)'),
      GetLastError: kernel32.func('uint32 __stdcall GetLastError()'),
    };
    return cachedBindings;
  } catch (err) {
    console.error('[PackItUp] Failed to initialize Win32 koffi bindings:', err);
    cachedBindings = null;
    return null;
  }
}

function readUtf16String(buf: Uint16Array, len: number): string {
  if (len <= 0) return '';
  return Buffer.from(buf.buffer, buf.byteOffset, len * 2).toString('utf16le');
}

function sendScanCode(win32: Win32Bindings, scanCode: number, keyUp: boolean): number {
  const input = {
    type: INPUT_KEYBOARD,
    u: {
      ki: {
        wVk: 0,
        wScan: scanCode,
        dwFlags: KEYEVENTF_SCANCODE | (keyUp ? KEYEVENTF_KEYUP : 0),
        time: 0,
        dwExtraInfo: 0,
      },
    },
  };
  return win32.SendInput(1, [input], win32.inputSize);
}

/**
 * Safely locates a running Minecraft: Java Edition window (GLFW30 class, title starting with "Minecraft"),
 * verifies foreground focus strictly matches that HWND, and emits hardware scan-code F3 + T via Win32 SendInput.
 * Never spawns PowerShell or cmd.exe.
 */
export async function reloadMinecraftWindow(): Promise<MinecraftReloadResult> {
  if (process.platform !== 'win32') {
    return { status: 'unsupported' };
  }

  const win32 = loadWin32Bindings();
  if (!win32) {
    return { status: 'unsupported', error: 'Win32 bindings unavailable.' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let targetHwnd: any = null;
  let targetTitle = '';

  const classBuf = new Uint16Array(256);
  const titleBuf = new Uint16Array(512);

  const cb = win32.koffi.register(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (hwnd: any) => {
      if (!win32.IsWindowVisible(hwnd)) return true;
      const cLen = win32.GetClassNameW(hwnd, classBuf, classBuf.length);
      const className = readUtf16String(classBuf, cLen);
      if (className !== 'GLFW30') return true;

      const tLen = win32.GetWindowTextW(hwnd, titleBuf, titleBuf.length);
      const title = readUtf16String(titleBuf, tLen);
      if (title.startsWith('Minecraft')) {
        targetHwnd = hwnd;
        targetTitle = title;
        return false; // stop enumeration
      }
      return true;
    },
    win32.koffi.pointer(win32.EnumWindowsProc)
  );

  try {
    win32.EnumWindows(cb, 0);
  } finally {
    win32.koffi.unregister(cb);
  }

  if (!targetHwnd) {
    return { status: 'not-running' };
  }

  try {
    if (win32.IsIconic(targetHwnd)) {
      win32.ShowWindow(targetHwnd, SW_RESTORE);
      await sleep(60);
    }

    win32.SetForegroundWindow(targetHwnd);
    await sleep(40);

    const fgHwnd = win32.GetForegroundWindow();
    const targetAddr = win32.koffi.address(targetHwnd);
    const fgAddr = fgHwnd ? win32.koffi.address(fgHwnd) : 0;

    if (!fgHwnd || fgAddr !== targetAddr) {
      return { status: 'focus-failed', windowTitle: targetTitle };
    }

    // Hardware scan-code chord: F3 down -> 50ms -> T down -> 40ms -> T up -> 50ms -> F3 up
    if (sendScanCode(win32, SC_F3, false) === 0) {
      const errCode = win32.GetLastError();
      return { status: errCode === 5 ? 'admin-blocked' : 'admin-blocked', windowTitle: targetTitle };
    }
    await sleep(50);

    if (sendScanCode(win32, SC_T, false) === 0) {
      sendScanCode(win32, SC_F3, true);
      return { status: 'admin-blocked', windowTitle: targetTitle };
    }
    await sleep(40);

    sendScanCode(win32, SC_T, true);
    await sleep(50);

    sendScanCode(win32, SC_F3, true);

    return { status: 'reloaded', windowTitle: targetTitle };
  } catch (err) {
    return {
      status: 'admin-blocked',
      windowTitle: targetTitle,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
