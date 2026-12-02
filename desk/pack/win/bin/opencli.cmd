@rem company-shell-path-v1: `opencli` in the agents shell runs the OpenCLI this desk ships with, on its own Node.
@rem company-opencli-local-v1: on a desk the company server runs for its person (TDH_DESK_HUB set by desk_hub.js),
@rem the command goes to that person's own computer and Chrome instead (opencli-remote.js). One line, no label:
@rem labels are not found reliably in a file with LF line ends; EXIT /B with no number keeps node's exit code.
@if defined TDH_DESK_HUB "%~dp0..\node\node.exe" "%~dp0..\opencli-remote.js" %* & exit /b
@"%~dp0..\node\node.exe" "%~dp0..\opencli\node_modules\@jackwener\opencli\dist\src\main.js" %*
