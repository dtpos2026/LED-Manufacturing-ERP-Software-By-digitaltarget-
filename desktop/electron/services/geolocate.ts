/** Exact position from Windows itself (Wi-Fi / GPS / Windows Location Service), which Electron's own geolocation cannot do without a Google key.
 *  Needs Windows Settings > Privacy > Location ON (and "let desktop apps access your location"). */
import { execFile } from 'node:child_process';

export type Fix = { ok: true; lat: number; lng: number; accuracy: number } | { ok: false; reason: 'denied' | 'unavailable' | 'unsupported' };
const SCRIPT = `
Add-Type -AssemblyName System.Device
$w = New-Object System.Device.Location.GeoCoordinateWatcher([System.Device.Location.GeoPositionAccuracy]::High)
$null = $w.TryStart($false, [TimeSpan]::FromSeconds(8))
$end = (Get-Date).AddSeconds(14)
while ((Get-Date) -lt $end -and $w.Position.Location.IsUnknown) { Start-Sleep -Milliseconds 300 }
$l = $w.Position.Location
$ci = [cultureinfo]::InvariantCulture
if ($l.IsUnknown) { Write-Output ('{"ok":false,"permission":"' + $w.Permission + '","status":"' + $w.Status + '"}') }
else { Write-Output ('{"ok":true,"lat":' + $l.Latitude.ToString($ci) + ',"lng":' + $l.Longitude.ToString($ci) + ',"acc":' + $l.HorizontalAccuracy.ToString($ci) + '}') }
$w.Stop()
`;
export function windowsFix(): Promise<Fix> {
  if (process.platform !== 'win32') return Promise.resolve({ ok: false, reason: 'unsupported' });
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], { timeout: 30_000, windowsHide: true }, (err, stdout) => {
      try {
        const j = JSON.parse(String(stdout).trim().split(/\r?\n/).filter(Boolean).pop() ?? '{}');
        if (j.ok && Math.abs(j.lat) <= 90 && Math.abs(j.lng) <= 180 && !(j.lat === 0 && j.lng === 0)) return resolve({ ok: true, lat: j.lat, lng: j.lng, accuracy: Math.max(1, Math.round(Number(j.acc) || 100)) });
        resolve({ ok: false, reason: j.permission === 'Denied' || j.status === 'Disabled' ? 'denied' : 'unavailable' });
      } catch { resolve({ ok: false, reason: err ? 'unavailable' : 'unavailable' }); }
    });
  });
}
