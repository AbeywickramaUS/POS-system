using System;
using System.IO;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Text;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public sealed class ReceiptLine {
    public string text { get; set; }
    public int size { get; set; }
    public bool bold { get; set; }
    public bool left { get; set; }
    public bool logo { get; set; }
    public string[] cells { get; set; }
    public bool rule { get; set; }
}

public static class ThermalReceipt {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    private class Document { public string name, file, type = "RAW"; }

    [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
    [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern int StartDocPrinter(IntPtr handle, int level, [In]Document doc);
    [DllImport("winspool.drv", SetLastError=true)]
    private static extern bool WritePrinter(IntPtr handle, byte[] bytes, int count, out int written);
    [DllImport("winspool.drv", SetLastError=true)]
    private static extern bool EndDocPrinter(IntPtr handle);
    [DllImport("winspool.drv")] private static extern bool AbortPrinter(IntPtr handle);
    [DllImport("winspool.drv")] private static extern bool ClosePrinter(IntPtr handle);

    // A 203 dpi Xprinter accepts 576 printable dots on an 80 mm roll.
    // Each measured block adds only its own raster rows to the same slip.
    public static byte[] Render(ReceiptLine[] lines, int width, string logoPath, out int dots) {
        dots = 0;
        using (var logo = Image.FromFile(logoPath))
        using (var output = new MemoryStream())
        using (var probe = new Bitmap(1,1))
        using (var measure = Graphics.FromImage(probe))
        using (var format = new StringFormat { Alignment = StringAlignment.Center }) {
            output.Write(new byte[] {27,64,27,97,1},0,5);
            int stride = width / 8;
            foreach (var line in lines) {
                using (var font = new Font(line.logo ? "Arial" : "Nirmala UI", Math.Max(12,line.size), line.bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel)) {
                    int contentWidth = width - 24;
                    int cellWidth = line.cells == null ? contentWidth : contentWidth / line.cells.Length;
                    int logoWidth = 88; // 11 mm at 203 dpi
                    int logoHeight = logo.Height * logoWidth / logo.Width;
                    int h = 5;
                    if (line.rule) h = 12;
                    else if (line.logo) h = logoHeight;
                    else foreach (var text in line.cells ?? new string[]{line.text}) {
                        h = Math.Max(h, 3 + (int)Math.Ceiling(measure.MeasureString(text,font,cellWidth-4,format).Height));
                    }
                    using (var bmp = new Bitmap(width,h,PixelFormat.Format24bppRgb)) {
                        using (var g = Graphics.FromImage(bmp)) {
                            g.Clear(Color.White);
                            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                            if (line.rule) g.DrawLine(Pens.Black,12,7,width-13,7);
                            else if (line.logo) {
                                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                                g.DrawImage(logo,12,0,logoWidth,logoHeight);
                                int titleWidth = contentWidth-logoWidth-10;
                                SizeF natural = measure.MeasureString(line.text,font);
                                float titleSize = font.Size * Math.Min(1f,Math.Min(titleWidth/Math.Max(1f,natural.Width),h/Math.Max(1f,natural.Height)));
                                using (var titleFont = new Font(font.FontFamily,titleSize,font.Style,GraphicsUnit.Pixel))
                                using (var titleFormat = new StringFormat { Alignment=StringAlignment.Center, LineAlignment=StringAlignment.Center, FormatFlags=StringFormatFlags.NoWrap }) {
                                    g.DrawString(line.text,titleFont,Brushes.Black,new RectangleF(12+logoWidth+10,0,titleWidth,h),titleFormat);
                                }
                            } else {
                                var cells = line.cells ?? new string[]{line.text};
                                for(int i=0;i<cells.Length;i++) {
                                    format.Alignment = line.cells == null ?
                                        (line.left ? StringAlignment.Near : StringAlignment.Center) :
                                        (i==0 ? StringAlignment.Near : StringAlignment.Far);
                                    g.DrawString(cells[i],font,Brushes.Black,new RectangleF(12+i*cellWidth,2,cellWidth-4,h-2),format);
                                }
                            }
                        }
                        // Short ESC/POS raster bands work with limited printer buffers.
                        var data = bmp.LockBits(new Rectangle(0,0,width,h),ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
                        try {
                            var pixels = new byte[data.Stride*h];
                            Marshal.Copy(data.Scan0,pixels,0,pixels.Length);
                            for (int top=0;top<h;top+=96) {
                                int rows=Math.Min(96,h-top);
                                byte[] band=new byte[stride*rows];
                                for(int y=0;y<rows;y++) for(int x=0;x<width;x++) {
                                    if(pixels[(top+y)*data.Stride+3*x]<170) band[y*stride+x/8] |= (byte)(128>>(x%8));
                                }
                                byte[] header={29,118,48,0,(byte)stride,0,(byte)rows,0};
                                output.Write(header,0,header.Length);
                                output.Write(band,0,band.Length);
                            }
                        } finally { bmp.UnlockBits(data); }
                    }
                    dots+=h;
                }
            }
            // Feed five lines after the footer before issuing the full cut.
            byte[] end={27,100,5,29,86,0};
            output.Write(end,0,end.Length);
            return output.ToArray();
        }
    }

    public static int Send(string printer, string title, byte[] data) {
        IntPtr h;
        if (!OpenPrinter(printer,out h,IntPtr.Zero)) throw new Win32Exception();
        try {
            int job=StartDocPrinter(h,1,new Document { name=title });
            if (job==0) throw new Win32Exception();
            try {
                int count;
                if (!WritePrinter(h,data,data.Length,out count) || count!=data.Length) throw new IOException("Incomplete spool write");
                if (!EndDocPrinter(h)) throw new Win32Exception();
                return job;
            } catch { AbortPrinter(h); throw; }
        } finally { ClosePrinter(h); }
    }
}

public sealed class ReceiptJob {
    public string logoPath { get; set; }
    public string printerName { get; set; }
    public string title { get; set; }
    public int paperWidth { get; set; }
    public ReceiptLine[] lines { get; set; }

    public static int Main(string[] args) {
        try {
            Console.InputEncoding = new System.Text.UTF8Encoding(false);
            var json = new System.Web.Script.Serialization.JavaScriptSerializer();
            var input = json.Deserialize<ReceiptJob>(Console.In.ReadToEnd());
            int dots, width = input.paperWidth == 58 ? 384 : 576;
            byte[] bytes = ThermalReceipt.Render(input.lines,width,input.logoPath,out dots);
            int jobId = args.Length == 1 && args[0] == "--measure" ? 0 :
                ThermalReceipt.Send(input.printerName,input.title,bytes);
            Console.WriteLine(json.Serialize(new { jobId, widthDots=width, heightDots=dots }));
            return 0;
        } catch(Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
