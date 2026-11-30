// A flat ODF spreadsheet as Google Sheets' functions arrive (formulas.md "Left-out functions"): A1 a GOOGLEFINANCE price
// cached as 123.45 under LiveDoc's S5 prefix, B1 doubling it. For the unit tests and the e2e alike.
export const LEFT_OUT_FODS = `<?xml version="1.0" encoding="UTF-8"?>
<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2"
  office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.spreadsheet">
  <office:body>
    <office:spreadsheet>
      <table:table table:name="Prices">
        <table:table-column table:number-columns-repeated="2"/>
        <table:table-row>
          <table:table-cell table:formula="of:=ORG.LIVEDOC.GOOGLEFINANCE(&quot;GOOG&quot;)" office:value-type="float" office:value="123.45"><text:p>123.45</text:p></table:table-cell>
          <table:table-cell table:formula="of:=[.A1]*2" office:value-type="float" office:value="246.9"><text:p>246.9</text:p></table:table-cell>
        </table:table-row>
      </table:table>
    </office:spreadsheet>
  </office:body>
</office:document>
`;
