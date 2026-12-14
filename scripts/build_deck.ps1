$pptxPath = "C:\ride-research-assistant-starter\ride-research-assistant\TVS_RiDE_Comprehensive_Solution_12_Slides.pptx"
$pdfPath = "C:\ride-research-assistant-starter\ride-research-assistant\TVS_RiDE_Comprehensive_Solution_12_Slides.pdf"
$pythonExe = "C:\ride-research-assistant-starter\ride-research-assistant\backend\.venv\Scripts\python.exe"
$scriptPath = "C:\ride-research-assistant-starter\ride-research-assistant\scripts\generate_creative_master_deck.py"

Write-Host "--- Generating Creative Master PPTX Deck ---"
& $pythonExe $scriptPath $pptxPath

if (-not (Test-Path $pptxPath)) {
    Write-Error "PPTX generation failed!"
    exit 1
}

Write-Host "--- Exporting to High-Fidelity PDF using Microsoft PowerPoint COM ---"
$ppt = New-Object -ComObject PowerPoint.Application
try {
    $pres = $ppt.Presentations.Open($pptxPath, 1, 0, 0)
    $pres.SaveAs($pdfPath, 32)
    $pres.Close()
    Write-Host "--- Successfully Exported PDF to $pdfPath ---"
} catch {
    Write-Error $_.Exception.Message
} finally {
    $ppt.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null
    [System.GC]::Collect()
    [System.GC]::WaitForPendingFinalizers()
}

Get-Item $pptxPath, $pdfPath | Format-Table Name, Length, LastWriteTime
