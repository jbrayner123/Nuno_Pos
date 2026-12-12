$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [Environment]::GetFolderPath("Desktop")
$Shortcut = $WshShell.CreateShortcut("$DesktopPath\NUNO Pet Shop.lnk")
$ExePath = Join-Path $PSScriptRoot "dist-desktop\NUNO Pet Shop-win32-x64\NUNO Pet Shop.exe"
$Shortcut.TargetPath = $ExePath
$Shortcut.WorkingDirectory = (Split-Path $ExePath)
$Shortcut.Description = "NUNO Pet Shop - Sistema de Gestión y Punto de Venta"
$Shortcut.Save()
Write-Host "¡Acceso directo a NUNO Pet Shop creado en el Escritorio exitosamente!"
