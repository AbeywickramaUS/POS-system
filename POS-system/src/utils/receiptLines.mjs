const amount = value => Number(value || 0).toFixed(2);

export function receiptLines({sale,settings}) {
  const lines = [{logo:true, text:(settings.shopName || '').trim().replace(/\s+(Mart)$/i, '\n$1'), size:44, bold:true}];
  const add = (text,size=23,bold=false,left=false) => text && lines.push({text:String(text),size,bold,left});
  const row = (cells,size=23,bold=false) => lines.push({cells,size,bold});
  const rule = () => lines.push({rule:true});
  add(settings.addressSinhala || settings.address,24);
  add(settings.telephone,24);
  const date = new Intl.DateTimeFormat('en-GB',{dateStyle:'short', timeStyle:'short',timeZone:'Asia/Colombo'}).format(new Date(sale.createdAt || Date.now()));
  row([date,sale.invoiceNo],23);
  rule();
  row(['ප්‍රමාණය','ඒකක මිල','වට්ටම','එකතුව'],24,true);
  rule();
  let savings=Number(sale.orderDiscount || 0);
  for(const item of sale.items) {
    add(item.sinhalaName || item.name,24,false,true);
    row([[item.quantity, item.unit].filter(value => value != null && value !== '').join(' '),amount(item.unitPrice),amount(item.discount),amount(item.lineTotal ?? item.quantity*item.unitPrice-(item.discount || 0))]);
    savings+=Number(item.discount || 0);
  }
  rule();
  if(sale.orderDiscount>0) {
    row(['උප එකතුව',amount(sale.subtotal)]);
    row(['බිල් වට්ටම',amount(sale.orderDiscount)]);
  }
  row(['මුළු එකතුව',amount(sale.grandTotal)],32,true);
  if (sale.returnedTotal > 0) {
    rule();
    add('ආපසු භාරගත් භාණ්ඩ',24,true);
    for (const returned of sale.returns || []) {
      const item = sale.items[returned.itemIndex];
      if (item) add(`${item.sinhalaName || item.name} × ${returned.quantity}`,22,false,true);
      row(['ආපසු අඩු කළ මුදල',amount(returned.refundAmount)],22);
    }
    row(['මුළු ආපසු අඩු කළ මුදල',amount(sale.returnedTotal)]);
    row(['ශුද්ධ එකතුව',amount(sale.grandTotal-sale.returnedTotal)],27,true);
  }
  row(['ගෙවූ මුදල',amount(sale.cashReceived)]);
  if(sale.paymentType==='credit') row(['ණය මුදල',amount(sale.creditAmount)],23,true);
  if(sale.paymentType!=='credit' || sale.changeGiven>0) row(['ඉතිරි මුදල',amount(sale.changeGiven)]);
  row(['භාණ්ඩ වර්ග',String(sale.items.length)]);
  if(savings>0) row(['ඔබේ ඉතිරිය',amount(savings)],24,true);
  rule();
  add(settings.receiptFooterSinhala || settings.receiptFooter || 'ස්තුතියි!',21);
  add('System by LogicGrid IT - 0769961604', 21);
  return lines;
}
