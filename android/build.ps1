$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$jdk = (Get-ChildItem .tools/jdk-* -Directory | Select-Object -First 1).FullName
$tools = "$PSScriptRoot/.tools/sdk/build-tools/35.0.0"

function Invoke-BuildStep($exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE) { throw "$exe failed with $LASTEXITCODE" }
}
if (!(Test-Path ../frontend/assets/ocr/worker.min.js)) {
    Push-Location ..
    Invoke-BuildStep node @('scripts/prepare-ocr.cjs')
    Pop-Location
}
$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = "$PSScriptRoot/.tools/sdk"
$env:GRADLE_USER_HOME = "$PSScriptRoot/.tools/gradle-cache"
Invoke-BuildStep '.tools/gradle-8.9/bin/gradle.bat' @('assembleDebug','--console','plain')
Invoke-BuildStep node @('test.mjs','build/web')
$apk = (Get-Item 'build/outputs/apk/debug/*-debug.apk').FullName
$entries = & "$jdk/bin/jar.exe" tf $apk
foreach ($entry in 'assets/index.html','assets/assets/js/app.js','assets/assets/reminders.js','assets/assets/android.css','assets/assets/css/app.css','assets/assets/mobile.js','assets/assets/templates.js','assets/assets/design.css','classes.dex') {
    if ($entries -notcontains $entry) { throw "Missing APK entry $entry" }
}
Invoke-BuildStep "$tools/zipalign.exe" @('-c','4',$apk)
Invoke-BuildStep "$jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'verify','--verbose',$apk)
Copy-Item $apk build/SHOMOY.apk -Force
