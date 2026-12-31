LifeDesk 1.0 - Windows x64 release build

This source package combines the latest LifeDesk application files with the existing Electron packaging configuration and an Electron bridge for the current floating timer/stopwatch API.

Target: Windows 10/11, 64-bit
Outputs: NSIS installer (.exe) and portable executable (.exe)

BUILD STEPS
1. Extract the complete ZIP to a normal writable folder (not inside Program Files or a protected Windows folder).
2. Install Node.js 22 LTS (64-bit) if it is not already installed.
3. Double-click Build-LifeDesk-Windows.bat.
4. Wait for dependency installation and both packaging targets to finish.
5. Find the outputs in the release folder.

IMPORTANT
- Keep your previous working installer and portable executable until this new build has been installed/launched and tested.
- The Electron main process explicitly retains the existing user-data folder: %APPDATA%\react-example.
- Do not delete or rename that folder during an update.
- This environment could not complete npm dependency installation, so the Windows packaging build itself has not yet been verified. If the batch file reports an error, preserve the full terminal output and share it for diagnosis.
