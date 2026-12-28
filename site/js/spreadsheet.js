import { createZip } from './zip.js';

const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const STYLES = { text: 1, header: 2, date: 3, money: 4, number: 5, link: 6 };
const EXCEL_EPOCH_DAYS = 25569;

const escapeXml = (value) =>
  String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

function columnName(index) {
  return index < 26 ? String.fromCharCode(65 + index) : columnName(Math.floor(index / 26) - 1) + columnName(index % 26);
}

function cell(reference, value, type) {
  if (value === null || value === undefined || value === '') return `<c r="${reference}" s="${STYLES[type]}"/>`;
  if (type === 'date') {
    return `<c r="${reference}" s="${STYLES.date}"><v>${Date.parse(`${value}Z`) / 86_400_000 + EXCEL_EPOCH_DAYS}</v></c>`;
  }
  if (typeof value === 'number') return `<c r="${reference}" s="${STYLES[type]}"><v>${value}</v></c>`;
  return `<c r="${reference}" s="${STYLES[type]}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function sheetXml({ columns, rows }) {
  const lines = [columns.map(({ title }, column) => cell(`${columnName(column)}1`, title, 'header'))];
  const links = [];
  rows.forEach((row, index) => {
    lines.push(columns.map(({ type = 'text' }, column) => {
      const reference = `${columnName(column)}${index + 2}`;
      if (type === 'link' && row[column]) links.push({ reference, url: row[column] });
      return cell(reference, row[column], type);
    }));
  });
  const range = `A1:${columnName(columns.length - 1)}${rows.length + 1}`;
  const xml = `${HEADER}<worksheet xmlns="${MAIN}" xmlns:r="${RELATIONS}">`
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${columns.map(({ width }, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${lines.map((cells, i) => `<row r="${i + 1}">${cells.join('')}</row>`).join('')}</sheetData>`
    + `<autoFilter ref="${range}"/>`
    + (links.length ? `<hyperlinks>${links.map(({ reference }, i) => `<hyperlink ref="${reference}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>` : '')
    + '</worksheet>';
  const relations = `${HEADER}<Relationships xmlns="${PACKAGE_RELATIONS}">${links.map(({ url }, i) =>
    `<Relationship Id="rId${i + 1}" Type="${RELATIONS}/hyperlink" Target="${escapeXml(url)}" TargetMode="External"/>`).join('')}</Relationships>`;
  return { xml, relations: links.length ? relations : null };
}

const STYLES_XML = `${HEADER}<styleSheet xmlns="${MAIN}">`
  + '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="165" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts>'
  + '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF2A1608"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FFA94400"/><name val="Calibri"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF47B20"/></patternFill></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + `<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${[[0, 0, 0], [0, 1, 2], [164, 0, 0], [165, 0, 0], [4, 0, 0], [0, 2, 0]].map(([format, font, fill]) =>
    `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`).join('')}</cellXfs>`
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

export function createSpreadsheet(sheets) {
  const files = [
    ['[Content_Types].xml', `${HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${HEADER}<Relationships xmlns="${PACKAGE_RELATIONS}"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${HEADER}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets>${sheets.map(({ name }, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEADER}<Relationships xmlns="${PACKAGE_RELATIONS}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RELATIONS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${RELATIONS}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES_XML],
  ];
  sheets.forEach((sheet, i) => {
    const { xml, relations } = sheetXml(sheet);
    files.push([`xl/worksheets/sheet${i + 1}.xml`, xml]);
    if (relations) files.push([`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, relations]);
  });
  return createZip(files.map(([name, content]) => ({ name, content })), TYPE);
}
