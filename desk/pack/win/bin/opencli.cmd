@rem company-shell-path-v1: `opencli` in the agents shell runs the OpenCLI this desk ships with, on its own Node.
@rem company-opencli-local-v1: on a desk the company server runs for its person (TDH_DESK_HUB set by desk_hub.js),
@rem the command goes to that person's own computer and Chrome instead (opencli-remote.js). No labels (not found
@rem reliably in a file with LF line ends) and no EXIT /B (it dropped node's exit code): the entry is picked first,
@rem and node on the last line gives the script its exit code.
@setlocal
@if defined TDH_DESK_HUB (set "TDH_OCL_ENTRY=%~dp0..\opencli-remote.js") else (set "TDH_OCL_ENTRY=%~dp0..\opencli\node_modules\@jackwener\opencli\dist\src\main.js")
@"%~dp0..\node\node.exe" "%TDH_OCL_ENTRY%" %*
