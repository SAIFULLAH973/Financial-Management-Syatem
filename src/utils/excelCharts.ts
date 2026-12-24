import JSZip from 'jszip';

export interface ExcelChartRangeSpec {
  sheetName: string; // e.g. 'Analytics & Insights'
  // 1-indexed rows & Excel column letters
  series?: {
    startRow: number;
    endRow: number;
    labelCol: string; // e.g. 'A'
    salesCol: string; // e.g. 'B'
    expensesCol: string; // e.g. 'C'
    profitCol: string; // e.g. 'D'
    headerRow: number; // header row containing "Sales", "Expenses", "Profit"
  };
  expenseBreakdown?: {
    startRow: number;
    endRow: number;
    labelCol: string;
    valueCol: string;
    title: string;
  };
  // Zero-indexed anchor positions on the Analytics sheet (leaving room above for tables & logo)
  anchorStartRow: number; // 0-indexed row where top charts begin
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function quoteSheet(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function buildBarChartXml(spec: ExcelChartRangeSpec): string {
  const s = spec.series!;
  const q = quoteSheet(spec.sheetName);
  const catRef = `${q}!$${s.labelCol}$${s.startRow}:$${s.labelCol}$${s.endRow}`;
  const salesNameRef = `${q}!$${s.salesCol}$${s.headerRow}`;
  const salesValRef = `${q}!$${s.salesCol}$${s.startRow}:$${s.salesCol}$${s.endRow}`;
  const expNameRef = `${q}!$${s.expensesCol}$${s.headerRow}`;
  const expValRef = `${q}!$${s.expensesCol}$${s.startRow}:$${s.expensesCol}$${s.endRow}`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:roundedCorners val="0"/>
  <c:chart>
    <c:title>
      <c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr><a:t>Sales vs Expenses</a:t></a:r></a:p></c:rich></c:tx>
      <c:layout/>
      <c:overlay val="0"/>
    </c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:barChart>
        <c:barDir val="col"/>
        <c:grouping val="clustered"/>
        <c:varyColors val="0"/>
        <c:ser>
          <c:idx val="0"/>
          <c:order val="0"/>
          <c:tx><c:strRef><c:f>${escapeXml(salesNameRef)}</c:f></c:strRef></c:tx>
          <c:spPr><a:solidFill><a:srgbClr val="0F766E"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>
          <c:cat><c:strRef><c:f>${escapeXml(catRef)}</c:f></c:strRef></c:cat>
          <c:val><c:numRef><c:f>${escapeXml(salesValRef)}</c:f></c:numRef></c:val>
        </c:ser>
        <c:ser>
          <c:idx val="1"/>
          <c:order val="1"/>
          <c:tx><c:strRef><c:f>${escapeXml(expNameRef)}</c:f></c:strRef></c:tx>
          <c:spPr><a:solidFill><a:srgbClr val="DC2626"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>
          <c:cat><c:strRef><c:f>${escapeXml(catRef)}</c:f></c:strRef></c:cat>
          <c:val><c:numRef><c:f>${escapeXml(expValRef)}</c:f></c:numRef></c:val>
        </c:ser>
        <c:axId val="1001"/>
        <c:axId val="1002"/>
      </c:barChart>
      <c:catAx>
        <c:axId val="1001"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="b"/>
        <c:majorTickMark val="out"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>
        <c:crossAx val="1002"/>
        <c:crosses val="autoZero"/>
        <c:auto val="1"/>
        <c:lblAlgn val="ctr"/>
        <c:lblOffset val="100"/>
      </c:catAx>
      <c:valAx>
        <c:axId val="1002"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="l"/>
        <c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>
        <c:majorTickMark val="none"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:spPr><a:ln><a:noFill/></a:ln></c:spPr>
        <c:crossAx val="1001"/>
        <c:crosses val="autoZero"/>
        <c:crossBetween val="between"/>
      </c:valAx>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="t"/>
      <c:overlay val="0"/>
    </c:legend>
    <c:plotVisOnly val="1"/>
  </c:chart>
  <c:spPr>
    <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
    <a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
  </c:spPr>
</c:chartSpace>`;
}

function buildPieChartXml(spec: ExcelChartRangeSpec): string {
  const e = spec.expenseBreakdown!;
  const q = quoteSheet(spec.sheetName);
  const catRef = `${q}!$${e.labelCol}$${e.startRow}:$${e.labelCol}$${e.endRow}`;
  const valRef = `${q}!$${e.valueCol}$${e.startRow}:$${e.valueCol}$${e.endRow}`;
  const colors = ['0F766E', '0284C7', 'D97706', 'DC2626', '7C3AED', '16A34A', '64748B', '0D9488'];
  const count = Math.max(1, e.endRow - e.startRow + 1);
  const dPts = Array.from({ length: count })
    .map(
      (_, i) =>
        `<c:dPt><c:idx val="${i}"/><c:spPr><a:solidFill><a:srgbClr val="${colors[i % colors.length]}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:roundedCorners val="0"/>
  <c:chart>
    <c:title>
      <c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr><a:t>${escapeXml(e.title)}</a:t></a:r></a:p></c:rich></c:tx>
      <c:layout/>
      <c:overlay val="0"/>
    </c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:pieChart>
        <c:varyColors val="1"/>
        <c:ser>
          <c:idx val="0"/>
          <c:order val="0"/>
          <c:tx><c:v>Expense Breakdown</c:v></c:tx>
          ${dPts}
          <c:dLbls>
            <c:showLegendKey val="0"/>
            <c:showVal val="0"/>
            <c:showCatName val="0"/>
            <c:showSerName val="0"/>
            <c:showPercent val="1"/>
          </c:dLbls>
          <c:cat><c:strRef><c:f>${escapeXml(catRef)}</c:f></c:strRef></c:cat>
          <c:val><c:numRef><c:f>${escapeXml(valRef)}</c:f></c:numRef></c:val>
        </c:ser>
        <c:firstSliceAng val="0"/>
      </c:pieChart>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="r"/>
      <c:overlay val="0"/>
    </c:legend>
    <c:plotVisOnly val="1"/>
  </c:chart>
  <c:spPr>
    <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
    <a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
  </c:spPr>
</c:chartSpace>`;
}

function buildLineChartXml(spec: ExcelChartRangeSpec): string {
  const s = spec.series!;
  const q = quoteSheet(spec.sheetName);
  const catRef = `${q}!$${s.labelCol}$${s.startRow}:$${s.labelCol}$${s.endRow}`;
  const profitNameRef = `${q}!$${s.profitCol}$${s.headerRow}`;
  const profitValRef = `${q}!$${s.profitCol}$${s.startRow}:$${s.profitCol}$${s.endRow}`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:roundedCorners val="0"/>
  <c:chart>
    <c:title>
      <c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr><a:t>Profit Trend</a:t></a:r></a:p></c:rich></c:tx>
      <c:layout/>
      <c:overlay val="0"/>
    </c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:lineChart>
        <c:grouping val="standard"/>
        <c:varyColors val="0"/>
        <c:ser>
          <c:idx val="0"/>
          <c:order val="0"/>
          <c:tx><c:strRef><c:f>${escapeXml(profitNameRef)}</c:f></c:strRef></c:tx>
          <c:spPr>
            <a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="0F766E"/></a:solidFill></a:ln>
          </c:spPr>
          <c:marker>
            <c:symbol val="circle"/>
            <c:size val="6"/>
            <c:spPr><a:solidFill><a:srgbClr val="0F766E"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr>
          </c:marker>
          <c:cat><c:strRef><c:f>${escapeXml(catRef)}</c:f></c:strRef></c:cat>
          <c:val><c:numRef><c:f>${escapeXml(profitValRef)}</c:f></c:numRef></c:val>
          <c:smooth val="0"/>
        </c:ser>
        <c:marker val="1"/>
        <c:axId val="2001"/>
        <c:axId val="2002"/>
      </c:lineChart>
      <c:catAx>
        <c:axId val="2001"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="b"/>
        <c:majorTickMark val="out"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>
        <c:crossAx val="2002"/>
        <c:crosses val="autoZero"/>
        <c:auto val="1"/>
        <c:lblAlgn val="ctr"/>
        <c:lblOffset val="100"/>
      </c:catAx>
      <c:valAx>
        <c:axId val="2002"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="l"/>
        <c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>
        <c:majorTickMark val="none"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:spPr><a:ln><a:noFill/></a:ln></c:spPr>
        <c:crossAx val="2001"/>
        <c:crosses val="autoZero"/>
        <c:crossBetween val="between"/>
      </c:valAx>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="t"/>
      <c:overlay val="0"/>
    </c:legend>
    <c:plotVisOnly val="1"/>
  </c:chart>
  <c:spPr>
    <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
    <a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
  </c:spPr>
</c:chartSpace>`;
}

function buildChartAnchorXml(
  rId: string,
  shapeId: number,
  name: string,
  fromCol: number,
  fromRow: number,
  toCol: number,
  toRow: number
): string {
  return `<xdr:twoCellAnchor>
  <xdr:from><xdr:col>${fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
  <xdr:to><xdr:col>${toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
  <xdr:graphicFrame macro="">
    <xdr:nvGraphicFramePr>
      <xdr:cNvPr id="${shapeId}" name="${escapeXml(name)}"/>
      <xdr:cNvGraphicFramePr/>
    </xdr:nvGraphicFramePr>
    <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
    <a:graphic>
      <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
        <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${rId}"/>
      </a:graphicData>
    </a:graphic>
  </xdr:graphicFrame>
  <xdr:clientData/>
</xdr:twoCellAnchor>`;
}

/**
 * Injects real native OOXML charts (Bar: Sales vs Expenses, Pie: Expense Breakdown,
 * Line: Profit Trend) into the first worksheet of an exceljs-generated .xlsx buffer,
 * safely coexisting with any embedded business logo image already in the drawing.
 */
export async function injectNativeExcelCharts(
  xlsxBuffer: ArrayBuffer | Uint8Array,
  spec: ExcelChartRangeSpec
): Promise<Uint8Array> {
  const hasBar = Boolean(spec.series && spec.series.endRow >= spec.series.startRow);
  const hasPie = Boolean(
    spec.expenseBreakdown && spec.expenseBreakdown.endRow >= spec.expenseBreakdown.startRow
  );
  if (!hasBar && !hasPie) {
    return xlsxBuffer instanceof Uint8Array ? xlsxBuffer : new Uint8Array(xlsxBuffer);
  }

  const zip = await JSZip.loadAsync(xlsxBuffer);
  const chartsToAdd: { fileName: string; xml: string; name: string; pos: [number, number, number, number] }[] = [];

  const r0 = spec.anchorStartRow;
  if (hasBar) {
    chartsToAdd.push({
      fileName: 'chart1.xml',
      xml: buildBarChartXml(spec),
      name: 'Sales vs Expenses Chart',
      pos: [0, r0, 5, r0 + 15],
    });
  }
  if (hasPie) {
    chartsToAdd.push({
      fileName: 'chart2.xml',
      xml: buildPieChartXml(spec),
      name: 'Expense Breakdown Chart',
      pos: hasBar ? [5, r0, 9, r0 + 15] : [0, r0, 5, r0 + 15],
    });
  }
  if (hasBar) {
    chartsToAdd.push({
      fileName: 'chart3.xml',
      xml: buildLineChartXml(spec),
      name: 'Profit Trend Chart',
      pos: [0, r0 + 16, 9, r0 + 30],
    });
  }

  // Write chart XML files
  chartsToAdd.forEach((c) => {
    zip.file(`xl/charts/${c.fileName}`, c.xml);
  });

  // Update [Content_Types].xml
  const ctFile = zip.file('[Content_Types].xml');
  if (ctFile) {
    let ctXml = await ctFile.async('string');
    chartsToAdd.forEach((c) => {
      const partName = `/xl/charts/${c.fileName}`;
      if (!ctXml.includes(partName)) {
        const override = `<Override PartName="${partName}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`;
        ctXml = ctXml.replace('</Types>', `${override}</Types>`);
      }
    });

    // Ensure drawing override exists if we create a new drawing below
    zip.file('[Content_Types].xml', ctXml);
  }

  // Locate sheet1.xml and check if exceljs already attached a drawing (e.g. for the business logo)
  const sheet1Path = 'xl/worksheets/sheet1.xml';
  const sheet1File = zip.file(sheet1Path);
  if (!sheet1File) {
    return await zip.generateAsync({ type: 'uint8array' });
  }
  let sheet1Xml = await sheet1File.async('string');
  const sheet1RelsPath = 'xl/worksheets/_rels/sheet1.xml.rels';
  const existingSheet1Rels = zip.file(sheet1RelsPath);
  let sheet1RelsXml = existingSheet1Rels
    ? await existingSheet1Rels.async('string')
    : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;

  const drawingTagMatch = sheet1Xml.match(/<drawing[^>]*r:id="([^"]+)"[^>]*\/?>/);
  let drawingTarget = 'xl/drawings/drawing1.xml';

  if (drawingTagMatch) {
    const drawRid = drawingTagMatch[1];
    const relRegex = new RegExp(`Id="${drawRid}"[^>]*Target="([^"]+)"`);
    const targetMatch = sheet1RelsXml.match(relRegex);
    if (targetMatch) {
      const rawTarget = targetMatch[1].replace(/^\.\.\//, '');
      drawingTarget = rawTarget.startsWith('xl/') ? rawTarget : `xl/${rawTarget}`;
    }
  } else {
    // Find an unused drawing index so we never collide with other sheets' logo drawings
    let idx = 1;
    while (zip.file(`xl/drawings/drawing${idx}.xml`)) idx++;
    drawingTarget = `xl/drawings/drawing${idx}.xml`;
    const drawFileName = `drawing${idx}.xml`;

    // Add drawing relationship to sheet1.xml.rels
    const drawRid = 'rIdChartsDraw';
    const relEntry = `<Relationship Id="${drawRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/${drawFileName}"/>`;
    sheet1RelsXml = sheet1RelsXml.replace('</Relationships>', `${relEntry}</Relationships>`);
    zip.file(sheet1RelsPath, sheet1RelsXml);

    // Insert <drawing r:id="..."/> at valid OOXML position before </worksheet>
    const drawingTag = `<drawing r:id="${drawRid}"/>`;
    if (sheet1Xml.includes('<extLst')) {
      sheet1Xml = sheet1Xml.replace('<extLst', `${drawingTag}<extLst`);
    } else if (sheet1Xml.includes('<tableParts')) {
      sheet1Xml = sheet1Xml.replace('<tableParts', `${drawingTag}<tableParts`);
    } else {
      sheet1Xml = sheet1Xml.replace('</worksheet>', `${drawingTag}</worksheet>`);
    }
    zip.file(sheet1Path, sheet1Xml);

    // Create empty drawing XML & register content type
    const newDrawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"></xdr:wsDr>`;
    zip.file(drawingTarget, newDrawingXml);

    const ctFile2 = zip.file('[Content_Types].xml');
    if (ctFile2) {
      let ctXml2 = await ctFile2.async('string');
      const dPart = `/${drawingTarget}`;
      if (!ctXml2.includes(dPart)) {
        ctXml2 = ctXml2.replace(
          '</Types>',
          `<Override PartName="${dPart}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`
        );
        zip.file('[Content_Types].xml', ctXml2);
      }
    }
  }

  // Ensure drawing XML has chart anchors & relationships (preserving any existing logo anchor!)
  const drawingFileName = drawingTarget.split('/').pop()!;
  const drawingRelsPath = `xl/drawings/_rels/${drawingFileName}.rels`;
  const existingDrawRelsFile = zip.file(drawingRelsPath);
  let drawRelsXml = existingDrawRelsFile
    ? await existingDrawRelsFile.async('string')
    : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;

  const drawFile = zip.file(drawingTarget);
  if (!drawFile) {
    return await zip.generateAsync({ type: 'uint8array' });
  }
  let drawXml = await drawFile.async('string');

  // Ensure xmlns:r is declared on <xdr:wsDr>
  if (!drawXml.includes('xmlns:r=')) {
    drawXml = drawXml.replace(
      '<xdr:wsDr ',
      '<xdr:wsDr xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    );
  }

  const anchorsXml: string[] = [];
  chartsToAdd.forEach((c, i) => {
    const rId = `rIdNativeChart${i + 1}`;
    const rel = `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/${c.fileName}"/>`;
    drawRelsXml = drawRelsXml.replace('</Relationships>', `${rel}</Relationships>`);
    anchorsXml.push(
      buildChartAnchorXml(
        rId,
        100 + i,
        c.name,
        c.pos[0],
        c.pos[1],
        c.pos[2],
        c.pos[3]
      )
    );
  });

  drawXml = drawXml.replace('</xdr:wsDr>', `${anchorsXml.join('\n')}</xdr:wsDr>`);
  zip.file(drawingTarget, drawXml);
  zip.file(drawingRelsPath, drawRelsXml);

  return await zip.generateAsync({ type: 'uint8array' });
}
