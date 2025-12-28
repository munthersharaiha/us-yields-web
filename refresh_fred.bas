Attribute VB_Name = "FRED_Refresh"
Option Explicit

Public Sub RefreshFREDData()
    On Error GoTo ErrHandler

    Application.ScreenUpdating = False
    Application.EnableEvents = False
    Application.Calculation = xlCalculationManual

    Dim seriesIds As Variant
    seriesIds = Array("DFF", "DGS1MO", "DGS3MO", "DGS6MO", "DGS1", "DGS2", "DGS3", "DGS5", "DGS7", "DGS10", "DGS20", "DGS30", "DFII5", "DFII7", "DFII10", "DFII20", "DFII30")

    Dim weeklyMaps() As Object
    ReDim weeklyMaps(LBound(seriesIds) To UBound(seriesIds))

    Dim overallMin As Date, overallMax As Date
    Dim tipsMin As Date, tipsMax As Date
    Dim hasOverall As Boolean, hasTips As Boolean

    Dim i As Long
    For i = LBound(seriesIds) To UBound(seriesIds)
        Dim seriesMin As Date, seriesMax As Date
        Set weeklyMaps(i) = CreateObject("Scripting.Dictionary")
        LoadWeeklySeries CStr(seriesIds(i)), weeklyMaps(i), seriesMin, seriesMax

        If Not hasOverall Then
            overallMin = seriesMin
            overallMax = seriesMax
            hasOverall = True
        Else
            If seriesMin < overallMin Then overallMin = seriesMin
            If seriesMax > overallMax Then overallMax = seriesMax
        End If

        If Left$(CStr(seriesIds(i)), 4) = "DFII" Then
            If Not hasTips Then
                tipsMin = seriesMin
                tipsMax = seriesMax
                hasTips = True
            Else
                If seriesMin < tipsMin Then tipsMin = seriesMin
                If seriesMax > tipsMax Then tipsMax = seriesMax
            End If
        End If
    Next i

    If Not hasOverall Then Err.Raise vbObjectError + 1, , "No data fetched."

    Dim startRow As Long, endRow As Long, rowCount As Long
    startRow = 4
    rowCount = CLng((overallMax - overallMin) / 7) + 1
    endRow = startRow + rowCount - 1

    Dim tipsRowCount As Long, tipsEndRow As Long
    If hasTips Then
        tipsRowCount = CLng((tipsMax - tipsMin) / 7) + 1
        tipsEndRow = startRow + tipsRowCount - 1
    Else
        tipsRowCount = rowCount
        tipsEndRow = endRow
    End If

    Dim dataArr() As Variant
    ReDim dataArr(1 To rowCount, 1 To 18)

    Dim d As Date, j As Long
    For i = 1 To rowCount
        d = overallMax - 7 * (i - 1)
        dataArr(i, 1) = d

        For j = LBound(seriesIds) To UBound(seriesIds)
            Dim key As Long
            key = CLng(d)
            If weeklyMaps(j).Exists(key) Then
                dataArr(i, j + 2) = weeklyMaps(j)(key)
            Else
                dataArr(i, j + 2) = ""
            End If
        Next j
    Next i

    Dim wsData As Worksheet
    Set wsData = ThisWorkbook.Worksheets("Data")
    wsData.Range("A" & startRow).Resize(rowCount, 18).Value2 = dataArr

    ReplaceFormulas wsData.Range("V7:AH7"), "3500", CStr(endRow)
    ReplaceFormulas wsData.Range("V13:AH13"), "3500", CStr(endRow)
    ReplaceFormulas wsData.Range("V20:AA20"), "1200", CStr(tipsEndRow)
    ReplaceFormulas wsData.Range("V26:AA26"), "1200", CStr(tipsEndRow)
    ReplaceFormulas wsData.Range("V26:AA26"), "1000", CStr(tipsEndRow)

    UpdateScrollbars rowCount, tipsRowCount
    ExpandSeriesSheets rowCount
    ExpandSpreadAnalysis rowCount

    Application.Calculate

Cleanup:
    Application.Calculation = xlCalculationAutomatic
    Application.EnableEvents = True
    Application.ScreenUpdating = True
    Exit Sub

ErrHandler:
    MsgBox "Refresh failed: " & Err.Description, vbExclamation
    Resume Cleanup
End Sub

Private Sub LoadWeeklySeries(ByVal seriesId As String, ByVal dict As Object, ByRef minDate As Date, ByRef maxDate As Date)
    Dim url As String
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=" & seriesId

    Dim http As Object
    Set http = CreateObject("MSXML2.XMLHTTP")
    http.Open "GET", url, False
    http.send

    If http.Status <> 200 Then
        Err.Raise vbObjectError + 2, , "HTTP " & http.Status & " for " & seriesId
    End If

    Dim lines() As String
    lines = Split(http.responseText, vbLf)

    Dim first As Boolean
    first = True

    Dim i As Long
    For i = LBound(lines) To UBound(lines)
        Dim line As String
        line = Trim$(lines(i))
        If line = "" Then GoTo NextLine
        If Left$(line, 16) = "observation_date" Then GoTo NextLine

        Dim parts() As String
        parts = Split(line, ",")
        If UBound(parts) < 1 Then GoTo NextLine

        Dim dateStr As String, valStr As String
        dateStr = parts(0)
        valStr = parts(1)
        If valStr = "" Or valStr = "." Then GoTo NextLine

        Dim d As Date
        d = DateSerial(CInt(Left$(dateStr, 4)), CInt(Mid$(dateStr, 6, 2)), CInt(Mid$(dateStr, 9, 2)))

        Dim weekEnd As Date
        weekEnd = d + ((8 - Weekday(d, vbSunday)) Mod 7)

        dict(CLng(weekEnd)) = CDbl(valStr)

        If first Then
            minDate = weekEnd
            maxDate = weekEnd
            first = False
        Else
            If weekEnd < minDate Then minDate = weekEnd
            If weekEnd > maxDate Then maxDate = weekEnd
        End If

NextLine:
    Next i
End Sub

Private Sub ReplaceFormulas(ByVal rng As Range, ByVal oldText As String, ByVal newText As String)
    Dim c As Range
    For Each c In rng.Cells
        Dim f As String
        f = CStr(c.Formula)
        If InStr(1, f, oldText, vbTextCompare) > 0 Then
            c.Formula = Replace(f, oldText, newText)
        End If
    Next c
End Sub

Private Sub UpdateScrollbars(ByVal nominalRows As Long, ByVal tipsRows As Long)
    Dim ws As Worksheet
    Set ws = ThisWorkbook.Worksheets("Curve Analysis")

    Dim sh As Shape
    For Each sh In ws.Shapes
        If sh.Type = msoFormControl Then
            Dim cf As Object
            Set cf = sh.ControlFormat
            Select Case sh.Name
                Case "Scroll Bar 5", "Scroll Bar 8"
                    cf.Min = 1
                    cf.Max = nominalRows
                    If cf.Value > nominalRows Then cf.Value = nominalRows
                Case "Scroll Bar 12", "Scroll Bar 13"
                    cf.Min = 1
                    cf.Max = tipsRows
                    If cf.Value > tipsRows Then cf.Value = tipsRows
            End Select
        End If
    Next sh
End Sub

Private Sub ExpandSeriesSheets(ByVal rowCount As Long)
    Dim endRow As Long
    endRow = 2 + rowCount

    Dim sheets As Variant
    sheets = Array("Fed Funds", "1mo", "3mo", "6mo", "1yr", "2yr", "3yr", "5yr", "7yr", "10yr", "20yr", "30yr", "5yr TIPS", "7yr TIPS", "10yr TIPS", "20yr TIPS", "30yr TIPS")

    Dim s As Variant
    For Each s In sheets
        Dim ws As Worksheet
        Set ws = ThisWorkbook.Worksheets(CStr(s))

        ws.Range("A3:B3").AutoFill Destination:=ws.Range("A3:B" & endRow)

        Dim chObj As ChartObject
        For Each chObj In ws.ChartObjects
            Dim ser As Series
            For Each ser In chObj.Chart.SeriesCollection
                If InStr(1, ser.Formula, "$A$3:$A$3500", vbTextCompare) > 0 Then
                    ser.XValues = ws.Range("A3:A" & endRow)
                    ser.Values = ws.Range("B3:B" & endRow)
                End If
            Next ser
        Next chObj
    Next s
End Sub

Private Sub ExpandSpreadAnalysis(ByVal rowCount As Long)
    Dim ws As Worksheet
    Set ws = ThisWorkbook.Worksheets("Spread Analysis")

    Dim endRow As Long
    endRow = 3 + rowCount

    ws.Range("A4:D4").AutoFill Destination:=ws.Range("A4:D" & endRow)

    Dim chObj As ChartObject
    For Each chObj In ws.ChartObjects
        Dim ser As Series
        For Each ser In chObj.Chart.SeriesCollection
            If InStr(1, ser.Formula, "$A$4:$A$4001", vbTextCompare) > 0 Then
                ser.XValues = ws.Range("A4:A" & endRow)
                ser.Values = ws.Range("D4:D" & endRow)
            End If
        Next ser
    Next chObj
End Sub
