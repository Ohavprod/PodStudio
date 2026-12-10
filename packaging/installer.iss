; PodStudio Windows installer (Inno Setup 6.6+).  Built by packaging/build.py:
;   ISCC /DAppVersion=1.9.0 /DSourceDir=<build\dist\PodStudio> packaging\installer.iss
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\build\dist\PodStudio"
#endif

[Setup]
AppId={{8C1F3D2A-5B7E-4E3A-9C61-0F2D7A4B9E11}
AppName=PodStudio
AppVersion={#AppVersion}
AppVerName=PodStudio {#AppVersion}
AppPublisher=PodStudio
AppPublisherURL=https://github.com/Ohavprod/PodStudio-Download
AppSupportURL=https://github.com/Ohavprod/PodStudio-Download
AppUpdatesURL=https://github.com/Ohavprod/PodStudio-Download/releases
VersionInfoVersion={#AppVersion}
VersionInfoProductName=PodStudio
; per-user install by default: no admin prompt, and the app can update itself
PrivilegesRequired=lowest
DisableWelcomePage=no
DefaultDirName={autopf}\PodStudio
DisableProgramGroupPage=yes
UsePreviousAppDir=yes
OutputBaseFilename=PodStudio-Setup-{#AppVersion}
SetupIconFile=..\web\podstudio.ico
UninstallDisplayIcon={app}\PodStudio.exe
UninstallDisplayName=PodStudio
WizardStyle=modern dark
WizardImageFile=art\wizard-164.png,art\wizard-205.png,art\wizard-246.png,art\wizard-328.png,art\wizard-410.png
WizardSmallImageFile=art\small-58.png,art\small-72.png,art\small-87.png,art\small-116.png,art\small-145.png
WizardImageBackColor=#0b0f1a
Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
ChangesAssociations=yes
; Restart Manager off: it also picks up antivirus processes that scan our files (e.g. McAfee Framework
; Host), which it can't close, and the silent update then hangs. We close PodStudio ourselves below.
CloseApplications=no
; older PodStudio versions start updates with /CLOSEAPPLICATIONS, which turns Restart Manager back on:
; a filter that matches none of our files keeps it from checking (and aborting on) anything
CloseApplicationsFilter=*.podstudio-none
RestartApplications=no
ShowLanguageDialog=no

[Languages]
Name: "he"; MessagesFile: "compiler:Languages\Hebrew.isl"

[CustomMessages]
he.LaunchApp=פתח את PodStudio
he.FileType=פרויקט PodStudio

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; an update replaces the whole program folder (projects live elsewhere, in the user's PodStudio folder)
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\PodStudio"; Filename: "{app}\PodStudio.exe"
Name: "{autodesktop}\PodStudio"; Filename: "{app}\PodStudio.exe"; Tasks: desktopicon

[Registry]
; double-click a .pod project to open it in PodStudio
Root: HKA; Subkey: "Software\Classes\.pod"; ValueType: string; ValueName: ""; ValueData: "PodStudio.Project"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\PodStudio.Project"; ValueType: string; ValueName: ""; ValueData: "{cm:FileType}"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\PodStudio.Project\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\PodStudio.exe,0"
Root: HKA; Subkey: "Software\Classes\PodStudio.Project\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\PodStudio.exe"" ""%1"""

[Run]
Filename: "{app}\PodStudio.exe"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent runasoriginaluser
; after an in-app update: start again quietly, the open window reconnects by itself
Filename: "{app}\PodStudio.exe"; Parameters: "--no-browser"; Flags: nowait runasoriginaluser; Check: IsAppUpdate

[UninstallDelete]
; logs and the app window's browser profile (never the user's projects)
Type: filesandordirs; Name: "{localappdata}\PodStudio"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  rc: Integer;
begin
  // close a running PodStudio (only our own exe), then give it a moment to let go of its files
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM PodStudio.exe', '', SW_HIDE, ewWaitUntilTerminated, rc);
  Sleep(1500);
  Result := '';
end;

function IsAppUpdate: Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:UPDATE|0}') = '1');
end;
