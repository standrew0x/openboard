param(
  [Parameter(Mandatory = $true)][ValidateSet('save', 'read')][string]$Operation,
  [Parameter(Mandatory = $true)][string]$TargetPath
)
$ErrorActionPreference = 'Stop'
$temporaryPath = $null
$plainBytes = $null
try {
  Add-Type -AssemblyName System.Security
  $entropy = [Text.Encoding]::UTF8.GetBytes('Openboard/ngrok-token/v1')
  $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
  if ($Operation -eq 'save') {
    # The token arrives through a private pipe, never a command argument or file.
    $token = [Console]::In.ReadToEnd()
    if ($token -cnotmatch '^[\x21-\x7e]{16,512}$') { throw 'Invalid token' }
    $plainBytes = [Text.Encoding]::UTF8.GetBytes($token)
    $token = $null
    $encrypted = [Security.Cryptography.ProtectedData]::Protect($plainBytes, $entropy, $scope)
    $directory = [IO.Path]::GetDirectoryName($TargetPath)
    [IO.Directory]::CreateDirectory($directory) | Out-Null
    # Restrict only Openboard's credentials directory, never its parent folders.
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl.SetOwner($identity)
    foreach ($sid in @($identity, (New-Object Security.Principal.SecurityIdentifier('S-1-5-18')))) {
      $rule = New-Object Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
      $acl.AddAccessRule($rule)
    }
    [IO.Directory]::SetAccessControl($directory, $acl)
    $temporaryPath = [IO.Path]::Combine($directory, ([Guid]::NewGuid().ToString('N') + '.tmp'))
    $stream = New-Object IO.FileStream($temporaryPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try { $stream.Write($encrypted, 0, $encrypted.Length); $stream.Flush($true) } finally { $stream.Dispose() }
    if ([IO.File]::Exists($TargetPath)) { [IO.File]::Replace($temporaryPath, $TargetPath, [NullString]::Value) }
    else { [IO.File]::Move($temporaryPath, $TargetPath) }
    $temporaryPath = $null
    [Console]::Out.Write('ok')
  } else {
    $encrypted = [IO.File]::ReadAllBytes($TargetPath)
    $plainBytes = [Security.Cryptography.ProtectedData]::Unprotect($encrypted, $entropy, $scope)
    [Console]::Out.Write([Text.Encoding]::UTF8.GetString($plainBytes))
  }
} catch {
  [Console]::Error.Write('Secure credential operation failed.')
  exit 1
} finally {
  if ($null -ne $plainBytes) { [Array]::Clear($plainBytes, 0, $plainBytes.Length) }
  if ($temporaryPath -and [IO.File]::Exists($temporaryPath)) { [IO.File]::Delete($temporaryPath) }
}
