import { receiptLines } from './receiptLines.mjs';
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function buildReceiptHtml(data, logo = '/logo.png') {
  const width = Number(data.settings.paperWidth) === 58 ? 58 : 80;
  const rows = receiptLines(data).map(line => {
    if(line.logo) return '<header><img class="logo" alt="Shop logo" src="'+escape(logo)+'"><strong>'+line.text.split('\n').map(escape).join('<br>')+'</strong></header>';
    if(line.rule) return '<hr>';
    const style = 'font-size:'+line.size/8+'mm;font-weight:'+(line.bold?700:400);
    if(line.cells) return '<div class="row" style="'+style+';grid-template-columns:repeat('+line.cells.length+',minmax(0,1fr))">'+line.cells.map(c=>'<span>'+escape(c)+'</span>').join('')+'</div>';
    return '<div style="'+style+';text-align:'+(line.left?'left':'center')+'">'+escape(line.text)+'</div>';
  }).join('');
  return '<!doctype html><html lang="si"><meta charset="utf-8"><title>'+escape(data.sale.invoiceNo)+'</title><style>@page{margin:0}*{box-sizing:border-box}body{width:'+width+'mm;max-width:100%;padding:0 4mm 19mm;margin:0 auto;color:black;background:white;font:14px/1.25 "Nirmala UI",sans-serif;text-align:center;overflow-wrap:anywhere}header{display:flex;align-items:center;justify-content:center;gap:1.25mm;white-space:nowrap;text-align:center;font-size:'+(width===58?2.65:4.2)+'mm;font-family:Arial,sans-serif;font-weight:700;line-height:1.1}.logo{display:block;width:11mm;flex:none;filter:grayscale(1)}hr{border:0;border-top:1px solid;margin:1mm 0}.row{display:grid;gap:1mm;text-align:right}.row span:first-child{text-align:left}</style><body>'+rows+'</body></html>';
}
