using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;

namespace OsuStudioOverlay
{
    public sealed class BpmPoint
    {
        public double t { get; set; }
        public double bpm { get; set; }
    }

    public sealed class KeyEvent
    {
        public double s { get; set; }
        public double e { get; set; }
    }

    public sealed class HitResult
    {
        public double t { get; set; }
        public double? err { get; set; }
        public int res { get; set; }
        public int combo { get; set; }
        public int n300 { get; set; }
        public int n100 { get; set; }
        public int n50 { get; set; }
        public int nMiss { get; set; }
        public int sb { get; set; }
        public int score { get; set; }
        public double acc { get; set; }
        public double ur { get; set; }
        public double hp { get; set; }
        public int pp { get; set; }
        public int fcPp { get; set; }
    }

    public sealed class OverlayConfig
    {
        public int width { get; set; }
        public int height { get; set; }
        public int fps { get; set; }
        public double durationSec { get; set; }
        public double startMapMs { get; set; }
        public double clockRate { get; set; }
        public double stars { get; set; }
        public double w300 { get; set; }
        public double w100 { get; set; }
        public double w50 { get; set; }
        public double mapStart { get; set; }
        public double mapEnd { get; set; }
        public int fcFullPP { get; set; }
        public string fontPath { get; set; }
        public string skinBorderPath { get; set; }
        public bool hasPlayfieldBorder { get; set; }
        public bool fadeOnResults { get; set; }

        public bool showTopBar { get; set; }
        public bool showScore { get; set; }
        public bool showHpBar { get; set; }
        public bool showStrainGraph { get; set; }
        public bool showKeyOverlay { get; set; }
        public bool showTapBpm { get; set; }
        public bool showCombo { get; set; }
        public bool showHitError { get; set; }
        public bool showUR { get; set; }
        public bool showHitCounter { get; set; }
        public bool showPP { get; set; }
        public bool showFcPP { get; set; }

        public double[] aimStrains { get; set; }
        public double[] speedStrains { get; set; }
        public double[] readingStrains { get; set; }
        public BpmPoint[] bpmPoints { get; set; }
        public KeyEvent[] k1Events { get; set; }
        public KeyEvent[] k2Events { get; set; }
        public HitResult[] hitResults { get; set; }
    }

    internal static class DrawUtil
    {
        public static GraphicsPath RoundedRect(RectangleF r, float rad)
        {
            var path = new GraphicsPath();
            float d = Math.Min(rad * 2f, Math.Min(r.Width, r.Height));
            if (d <= 0.5f) { path.AddRectangle(r); return path; }
            path.AddArc(r.X, r.Y, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        public static GraphicsPath Capsule(RectangleF r)
        {
            var path = new GraphicsPath();
            if (r.Width <= r.Height)
            {
                float d = r.Width;
                if (r.Height <= d + 0.5f) { path.AddEllipse(r); return path; }
                path.AddArc(r.X, r.Y, d, d, 180, 180);
                path.AddArc(r.X, r.Bottom - d, d, d, 0, 180);
                path.CloseFigure();
            }
            else
            {
                float d = r.Height;
                if (r.Width <= d + 0.5f) { path.AddEllipse(r); return path; }
                path.AddArc(r.X, r.Y, d, d, 90, 180);
                path.AddArc(r.Right - d, r.Y, d, d, 270, 180);
                path.CloseFigure();
            }
            return path;
        }

        public static GraphicsPath StarPath(float cx, float cy, float outerR, float innerR)
        {
            var pts = new PointF[10];
            for (int i = 0; i < 10; i++)
            {
                double ang = -Math.PI / 2.0 + i * Math.PI / 5.0;
                float r = (i % 2 == 0) ? outerR : innerR;
                pts[i] = new PointF(cx + (float)Math.Cos(ang) * r, cy + (float)Math.Sin(ang) * r);
            }
            var p = new GraphicsPath();
            p.AddPolygon(pts);
            return p;
        }

        public static string FormatScore(int score)
        {
            var nfi = (NumberFormatInfo)CultureInfo.InvariantCulture.NumberFormat.Clone();
            nfi.NumberGroupSeparator = " ";
            return score.ToString("#,0", nfi);
        }

        public static string ComputeGrade(int n300, int n100, int n50, int nMiss)
        {
            int tot = n300 + n100 + n50 + nMiss;
            if (tot <= 0 || (n100 == 0 && n50 == 0 && nMiss == 0)) return "SS";
            double r300 = (double)n300 / tot;
            double r50 = (double)n50 / tot;
            if (r300 > 0.9 && r50 <= 0.01 && nMiss == 0) return "S";
            if ((r300 > 0.8 && nMiss == 0) || r300 > 0.9) return "A";
            if ((r300 > 0.7 && nMiss == 0) || r300 > 0.8) return "B";
            if (r300 > 0.6) return "C";
            return "D";
        }

        public static Color GradeColor(string g)
        {
            switch (g)
            {
                case "SS": return Color.FromArgb(255, 255, 224, 102);
                case "S":  return Color.FromArgb(255, 255, 210, 68);
                case "A":  return Color.FromArgb(255, 110, 232, 136);
                case "B":  return Color.FromArgb(255, 102, 184, 255);
                case "C":  return Color.FromArgb(255, 198, 138, 255);
                default:   return Color.FromArgb(255, 242, 107, 100);
            }
        }
    }

    // 4x Supersampled Bicubic Text Cache:
    // Renders every glyph/label at 4x resolution with FillMode.Winding + soft multi-tap shadow,
    // then downsamples 4x -> 1x with HighQualityBicubic for buttery Chromium-grade anti-aliasing!
    internal sealed class SmoothTextCache : IDisposable
    {
        public sealed class Sprite
        {
            public Bitmap Bmp;
            public float CenterX; // Anchor center inside Bmp (1x px)
            public float CenterY;
            public float InkW;    // Actual glyph ink width
        }

        private const int SS = 4;
        private readonly FontFamily _ff;
        private readonly Dictionary<string, Sprite> _cache = new Dictionary<string, Sprite>();
        private readonly StringFormat _sf;

        public SmoothTextCache(FontFamily ff)
        {
            _ff = ff;
            _sf = new StringFormat(StringFormat.GenericTypographic)
            {
                Alignment = StringAlignment.Near,
                LineAlignment = StringAlignment.Near,
                FormatFlags = StringFormatFlags.NoClip | StringFormatFlags.NoWrap | StringFormatFlags.MeasureTrailingSpaces
            };
        }

        private Sprite GetOrCreate(string text, FontStyle style, float pxSize, Color baseRgb, int shadowAlpha)
        {
            // Quantize size to 0.25px so smooth animations reuse sprites cleanly without bloating RAM
            int szQ = (int)Math.Round(pxSize * 4f);
            float sz = Math.Max(6f, szQ / 4f);
            string key = string.Concat(text, "|", ((int)style).ToString(CultureInfo.InvariantCulture), "|",
                szQ.ToString(CultureInfo.InvariantCulture), "|", baseRgb.R, ",", baseRgb.G, ",", baseRgb.B, "|", shadowAlpha);

            Sprite sp;
            if (_cache.TryGetValue(key, out sp)) return sp;
            if (_cache.Count > 900) ClearOldest();

            float hiSz = sz * SS;
            using (var gp = new GraphicsPath(FillMode.Winding))
            {
                gp.AddString(text, _ff, (int)style, hiSz, new PointF(0f, 0f), _sf);
                gp.FillMode = FillMode.Winding;
                RectangleF gb = gp.GetBounds();
                if (gb.Width < 0.5f || gb.Height < 0.5f)
                {
                    sp = new Sprite { Bmp = new Bitmap(2, 2, PixelFormat.Format32bppPArgb), CenterX = 1f, CenterY = 1f, InkW = 0f };
                    _cache[key] = sp;
                    return sp;
                }

                float padHi = Math.Max(14f, hiSz * 0.22f);
                // Align baseline consistently using font line-metrics so letters/digits never bob up and down!
                float em = _ff.GetEmHeight(style);
                float ascHi = hiSz * (_ff.GetCellAscent(style) / em);
                float capMidHi = ascHi * 0.62f;

                int outW = Math.Max(4, (int)Math.Ceiling((gb.Width + padHi * 2f) / SS));
                int outH = Math.Max(4, (int)Math.Ceiling((Math.Max(gb.Bottom, ascHi * 1.15f) - Math.Min(gb.Top, 0f) + padHi * 2f) / SS));
                int hiW = outW * SS;
                int hiH = outH * SS;

                float offX = padHi - gb.Left;
                float offY = padHi - Math.Min(gb.Top, 0f);

                using (var hiBmp = new Bitmap(hiW, hiH, PixelFormat.Format32bppPArgb))
                using (var hg = Graphics.FromImage(hiBmp))
                {
                    hg.SmoothingMode = SmoothingMode.HighQuality;
                    hg.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    hg.CompositingQuality = CompositingQuality.HighQuality;
                    hg.Clear(Color.Transparent);

                    using (var m = new Matrix())
                    {
                        m.Translate(offX, offY);
                        gp.Transform(m);
                    }

                    if (shadowAlpha > 4)
                    {
                        // Soft 3-pass shadow at 4x resolution -> silky Gaussian-like halo after bicubic 4x->1x!
                        float dy = Math.Max(3.5f, hiSz * 0.065f);
                        float blur = Math.Max(2.2f, hiSz * 0.038f);
                        int aCore = (int)(shadowAlpha * 0.52f);
                        int aHalo = (int)(shadowAlpha * 0.24f);
                        float[][] taps = new[]
                        {
                            new[] { -blur, dy - blur * 0.4f },
                            new[] {  blur, dy - blur * 0.4f },
                            new[] {  0f,   dy + blur * 0.8f },
                        };
                        using (var haloBr = new SolidBrush(Color.FromArgb(aHalo, 0, 0, 0)))
                        using (var coreBr = new SolidBrush(Color.FromArgb(aCore, 0, 0, 0)))
                        {
                            foreach (var tp in taps)
                            {
                                hg.TranslateTransform(tp[0], tp[1]);
                                hg.FillPath(haloBr, gp);
                                hg.ResetTransform();
                            }
                            hg.TranslateTransform(0f, dy);
                            hg.FillPath(coreBr, gp);
                            hg.ResetTransform();
                        }
                    }

                    using (var br = new SolidBrush(Color.FromArgb(255, baseRgb.R, baseRgb.G, baseRgb.B)))
                        hg.FillPath(br, gp);

                    var outBmp = new Bitmap(outW, outH, PixelFormat.Format32bppPArgb);
                    using (var og = Graphics.FromImage(outBmp))
                    {
                        og.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        og.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        og.CompositingQuality = CompositingQuality.HighQuality;
                        og.SmoothingMode = SmoothingMode.HighQuality;
                        og.Clear(Color.Transparent);
                        og.DrawImage(hiBmp, new Rectangle(0, 0, outW, outH), 0, 0, hiW, hiH, GraphicsUnit.Pixel);
                    }

                    sp = new Sprite
                    {
                        Bmp = outBmp,
                        CenterX = (offX + gb.Left + gb.Width * 0.5f) / SS,
                        CenterY = (offY + capMidHi) / SS,
                        InkW = gb.Width / SS,
                    };
                    _cache[key] = sp;
                    return sp;
                }
            }
        }

        private void ClearOldest()
        {
            foreach (var kv in _cache) kv.Value.Bmp.Dispose();
            _cache.Clear();
        }

        // align: -1 = left, 0 = center, +1 = right
        public void Draw(Graphics g, string text, FontStyle style, float pxSize, float anchorX, float centerY, int align, Color color, int shadowAlpha = 150)
        {
            if (string.IsNullOrEmpty(text) || color.A < 4) return;
            var sp = GetOrCreate(text, style, pxSize, color, shadowAlpha);
            float dx;
            if (align < 0) dx = anchorX - (sp.CenterX - sp.InkW * 0.5f);
            else if (align > 0) dx = anchorX - (sp.CenterX + sp.InkW * 0.5f);
            else dx = anchorX - sp.CenterX;
            float dy = centerY - sp.CenterY;

            if (color.A >= 253)
            {
                g.DrawImage(sp.Bmp, dx, dy, sp.Bmp.Width, sp.Bmp.Height);
            }
            else
            {
                float alpha = color.A / 255f;
                var cm = new ColorMatrix { Matrix33 = alpha };
                using (var ia = new ImageAttributes())
                {
                    ia.SetColorMatrix(cm, ColorMatrixFlag.Default, ColorAdjustType.Bitmap);
                    g.DrawImage(sp.Bmp,
                        new Rectangle((int)Math.Round(dx), (int)Math.Round(dy), sp.Bmp.Width, sp.Bmp.Height),
                        0, 0, sp.Bmp.Width, sp.Bmp.Height, GraphicsUnit.Pixel, ia);
                }
            }
        }

        public float MeasureInkWidth(string text, FontStyle style, float pxSize, Color color, int shadowAlpha = 150)
        {
            if (string.IsNullOrEmpty(text)) return 0f;
            return GetOrCreate(text, style, pxSize, color, shadowAlpha).InkW;
        }

        public void Dispose()
        {
            foreach (var kv in _cache) kv.Value.Bmp.Dispose();
            _cache.Clear();
            _sf.Dispose();
        }
    }

    // Per-digit smooth vertical odometer slot roller backed by 4x supersampled SmoothTextCache!
    internal sealed class OdometerRoller
    {
        private sealed class Slot
        {
            public char Prev;
            public char Curr;
            public double T = 1.0;
            public int Dir = 1;
        }

        private readonly Dictionary<int, Slot> _slots = new Dictionary<int, Slot>();
        private readonly double _animSec;
        private bool _initialized = false;

        public OdometerRoller(double animSec = 0.16)
        {
            _animSec = Math.Max(0.05, animSec);
        }

        public void Update(string text, double dtSec, int trendDir = 0)
        {
            if (string.IsNullOrEmpty(text)) return;
            int len = text.Length;
            for (int i = 0; i < len; i++)
            {
                int rIdx = len - 1 - i;
                char ch = text[i];
                Slot sl;
                if (!_slots.TryGetValue(rIdx, out sl))
                {
                    sl = new Slot { Prev = ch, Curr = ch, T = 1.0, Dir = 1 };
                    _slots[rIdx] = sl;
                }
                else if (sl.Curr != ch)
                {
                    if (!_initialized)
                    {
                        sl.Prev = ch; sl.Curr = ch; sl.T = 1.0;
                    }
                    else
                    {
                        sl.Prev = sl.Curr;
                        sl.Curr = ch;
                        sl.T = 0.0;
                        if (trendDir != 0) sl.Dir = trendDir;
                        else if (char.IsDigit(ch) && char.IsDigit(sl.Prev))
                            sl.Dir = (ch > sl.Prev || (sl.Prev == '9' && ch == '0')) ? 1 : -1;
                        else sl.Dir = 1;
                    }
                }
                else if (sl.T < 1.0)
                {
                    sl.T = Math.Min(1.0, sl.T + dtSec / _animSec);
                }
            }
            _initialized = true;
        }

        private static float CharAdvance(char ch, float pxSize)
        {
            if (ch == ' ') return pxSize * 0.28f;
            if (ch == '.' || ch == ',') return pxSize * 0.28f;
            if (ch == '/') return pxSize * 0.44f;
            if (ch == '%') return pxSize * 0.82f;
            if (ch == 'x') return pxSize * 0.52f;
            if (ch == 'p') return pxSize * 0.56f;
            if (ch == 'b' || ch == 'm') return pxSize * 0.66f;
            return pxSize * 0.58f;
        }

        public float MeasureWidth(string text, float pxSize)
        {
            if (string.IsNullOrEmpty(text)) return 0f;
            float w = 0f;
            for (int i = 0; i < text.Length; i++) w += CharAdvance(text[i], pxSize);
            return w;
        }

        public void Draw(
            Graphics g, SmoothTextCache tc, string text, FontStyle style, float pxSize,
            float anchorX, float centerY, int align, Color color, int shadowAlpha = 150)
        {
            if (string.IsNullOrEmpty(text) || color.A < 4) return;
            float totalW = MeasureWidth(text, pxSize);
            float x = align < 0 ? anchorX : (align > 0 ? anchorX - totalW : anchorX - totalW * 0.5f);
            float clipH = pxSize * 1.30f;
            float topY = centerY - clipH * 0.5f;

            var oldClip = g.Clip;
            g.SetClip(new RectangleF(x - pxSize * 0.4f, topY, totalW + pxSize * 0.8f, clipH), CombineMode.Intersect);

            int len = text.Length;
            for (int i = 0; i < len; i++)
            {
                char ch = text[i];
                float adv = CharAdvance(ch, pxSize);
                int rIdx = len - 1 - i;
                Slot sl;
                _slots.TryGetValue(rIdx, out sl);

                bool rolling = sl != null && sl.T < 0.999 && char.IsDigit(ch);
                if (!rolling)
                {
                    if (ch != ' ')
                        tc.Draw(g, ch.ToString(), style, pxSize, x + adv * 0.5f, centerY, 0, color, shadowAlpha);
                }
                else
                {
                    double inv = 1.0 - sl.T;
                    float ease = (float)(1.0 - inv * inv * inv);
                    float travel = pxSize * 0.78f;

                    int oldA = (int)(color.A * Math.Pow(1f - ease, 1.35));
                    if (oldA > 6 && sl.Prev != ' ')
                    {
                        float oldOff = -sl.Dir * ease * travel;
                        tc.Draw(g, sl.Prev.ToString(), style, pxSize, x + adv * 0.5f, centerY + oldOff, 0,
                            Color.FromArgb(oldA, color.R, color.G, color.B), shadowAlpha);
                    }

                    int newA = (int)(color.A * ease);
                    if (newA > 6)
                    {
                        float newOff = sl.Dir * (1f - ease) * travel;
                        tc.Draw(g, ch.ToString(), style, pxSize, x + adv * 0.5f, centerY + newOff, 0,
                            Color.FromArgb(newA, color.R, color.G, color.B), shadowAlpha);
                    }
                }
                x += adv;
            }
            g.Clip = oldClip;
        }
    }

    internal sealed class MinimalGhostRenderer : IDisposable
    {
        private readonly OverlayConfig _c;
        private readonly int _w;
        private readonly int _h;
        private readonly float _s;

        private readonly Bitmap _canvas;
        private readonly byte[] _rowBuf;
        private readonly byte[] _emptyBuf;

        private readonly PrivateFontCollection _pfc;
        private readonly FontFamily _ff;
        private readonly bool _ownsFamily;
        private readonly SmoothTextCache _tc;

        private readonly Bitmap _skinBorderBmp;
        private readonly Bitmap _strainLit;
        private readonly Bitmap _strainDim;
        private readonly RectangleF _strainPlotRect;
        private readonly double _keyCountStartMs;

        // Smooth animated state across frames (60/120fps)
        private bool _hasState = false;
        private double _dispHp = 1.0;
        private double _dispScore = 0.0;
        private double _dispAcc = 100.0;
        private double _dispUr = 0.0;
        private double _dispPp = 0.0;
        private double _dispFcPp = 0.0;
        private double _dispMeanErr = 0.0;
        private double _dispBpm1 = 0.0;
        private double _dispBpm2 = 0.0;
        private int _lastCombo = 0;
        private double _comboPunch = 0.0;

        // Per-digit odometer rollers
        private readonly OdometerRoller _rollScore = new OdometerRoller(0.11);
        private readonly OdometerRoller _rollAcc   = new OdometerRoller(0.16);
        private readonly OdometerRoller _rollCombo = new OdometerRoller(0.13);
        private readonly OdometerRoller _rollUr    = new OdometerRoller(0.18);
        private readonly OdometerRoller _rollPp    = new OdometerRoller(0.18);
        private readonly OdometerRoller _rollFcPp  = new OdometerRoller(0.20);
        private readonly OdometerRoller _rollK1    = new OdometerRoller(0.11);
        private readonly OdometerRoller _rollK2    = new OdometerRoller(0.11);

        public MinimalGhostRenderer(OverlayConfig cfg)
        {
            _c = cfg;
            _w = Math.Max(320, cfg.width > 0 ? cfg.width : 1920);
            _h = Math.Max(180, cfg.height > 0 ? cfg.height : 1080);
            _s = _w / 1920f;

            _canvas = new Bitmap(_w, _h, PixelFormat.Format32bppPArgb);
            _rowBuf = new byte[_w * _h * 4];
            _emptyBuf = new byte[_w * _h * 4];

            _pfc = new PrivateFontCollection();
            FontFamily loaded = null;
            try
            {
                if (!string.IsNullOrWhiteSpace(cfg.fontPath) && File.Exists(cfg.fontPath))
                {
                    _pfc.AddFontFile(cfg.fontPath);
                    if (_pfc.Families.Length > 0) loaded = _pfc.Families[0];
                }
            }
            catch { }
            if (loaded != null) { _ff = loaded; _ownsFamily = false; }
            else { _ff = new FontFamily("Segoe UI"); _ownsFamily = true; }

            _tc = new SmoothTextCache(_ff);
            _keyCountStartMs = Math.Max(0.0, _c.mapStart - 250.0);

            // Optional skin border (scorebar-bg.png) pre-scaled once with HighQualityBicubic
            if (!string.IsNullOrWhiteSpace(cfg.skinBorderPath) && File.Exists(cfg.skinBorderPath))
            {
                try
                {
                    using (var rawBorder = new Bitmap(cfg.skinBorderPath))
                    {
                        _skinBorderBmp = new Bitmap(_w, _h, PixelFormat.Format32bppPArgb);
                        using (var bg = Graphics.FromImage(_skinBorderBmp))
                        {
                            bg.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            bg.PixelOffsetMode = PixelOffsetMode.HighQuality;
                            bg.Clear(Color.Transparent);
                            bg.DrawImage(rawBorder, 0, 0, _w, _h);
                        }
                    }
                }
                catch { _skinBorderBmp = null; }
            }

            // Borderless floating strain graph (top-left, clear of HP bar and playfield)
            _strainPlotRect = new RectangleF(24f * _s, 86f * _s, 260f * _s, 92f * _s);
            if (_c.showStrainGraph && _c.aimStrains != null && _c.aimStrains.Length > 1)
            {
                _strainLit = BakeStrainBitmap((int)Math.Ceiling(_strainPlotRect.Width), (int)Math.Ceiling(_strainPlotRect.Height), true);
                _strainDim = BakeStrainBitmap((int)Math.Ceiling(_strainPlotRect.Width), (int)Math.Ceiling(_strainPlotRect.Height), false);
            }
        }

        private Bitmap BakeStrainBitmap(int pw, int ph, bool lit)
        {
            var bmp = new Bitmap(Math.Max(2, pw), Math.Max(2, ph), PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);

                int n = _c.aimStrains.Length;
                float step = (float)pw / (n - 1);
                float topPad = 5f * _s;
                float usableH = ph - topPad;

                var readPts = new PointF[n + 2];
                var spdPts  = new PointF[n + 2];
                var aimPts  = new PointF[n + 2];
                var aimLine = new PointF[n];

                for (int i = 0; i < n; i++)
                {
                    float x = i * step;
                    double r = Math.Max(0, _c.readingStrains[i]);
                    double s = Math.Max(0, _c.speedStrains[i]);
                    double a = Math.Max(0, _c.aimStrains[i]);

                    float yR = ph - (float)(r * usableH);
                    float yS = ph - (float)((r + s) * usableH);
                    float yA = ph - (float)((r + s + a) * usableH);

                    readPts[i] = new PointF(x, yR);
                    spdPts[i]  = new PointF(x, yS);
                    aimPts[i]  = new PointF(x, yA);
                    aimLine[i] = new PointF(x, yA);
                }
                readPts[n] = new PointF(pw, ph); readPts[n + 1] = new PointF(0, ph);
                spdPts[n]  = new PointF(pw, ph); spdPts[n + 1] = new PointF(0, ph);
                aimPts[n]  = new PointF(pw, ph); aimPts[n + 1] = new PointF(0, ph);

                int aAim = lit ? 172 : 52;
                int aSpd = lit ? 196 : 54;
                int aRed = lit ? 206 : 54;
                int aStk = lit ? 240 : 88;

                using (var bAim = new SolidBrush(Color.FromArgb(aAim, 106, 206, 112)))
                using (var bSpd = new SolidBrush(Color.FromArgb(aSpd, 232, 236, 242)))
                using (var bRed = new SolidBrush(Color.FromArgb(aRed, 232, 82, 74)))
                using (var pTop = new Pen(Color.FromArgb(aStk, 152, 245, 156), 1.6f * _s))
                {
                    g.FillPolygon(bAim, aimPts);
                    g.FillPolygon(bSpd, spdPts);
                    g.FillPolygon(bRed, readPts);
                    g.DrawLines(pTop, aimLine);
                }
            }
            return bmp;
        }

        private double GetBpmAt(double mapMs)
        {
            if (_c.bpmPoints == null || _c.bpmPoints.Length == 0) return 180;
            double bpm = _c.bpmPoints[0].bpm;
            for (int i = 0; i < _c.bpmPoints.Length; i++)
            {
                if (_c.bpmPoints[i].t <= mapMs) bpm = _c.bpmPoints[i].bpm;
                else break;
            }
            return bpm;
        }

        private int FindHitIndex(double mapMs, int hint)
        {
            var hits = _c.hitResults;
            if (hits == null || hits.Length == 0) return -1;
            int idx = Math.Max(-1, Math.Min(hint, hits.Length - 1));
            while (idx + 1 < hits.Length && hits[idx + 1].t <= mapMs) idx++;
            return idx;
        }

        private double ComputeKeyBpm(KeyEvent[] evs, double mapMs, out int count, out bool held)
        {
            count = 0;
            held = false;
            if (evs == null || evs.Length == 0) return 0;

            int lo = 0, hi = evs.Length - 1, last = -1;
            while (lo <= hi)
            {
                int mid = (lo + hi) >> 1;
                if (evs[mid].s <= mapMs) { last = mid; lo = mid + 1; }
                else hi = mid - 1;
            }
            if (last < 0) return 0;

            // Count only gameplay taps (ignoring pre-intro warmup spam!)
            int firstGp = 0;
            int l0 = 0, h0 = last;
            while (l0 <= h0)
            {
                int m = (l0 + h0) >> 1;
                if (evs[m].s < _keyCountStartMs) l0 = m + 1;
                else h0 = m - 1;
            }
            firstGp = l0;
            count = Math.Max(0, last - firstGp + 1);

            if (evs[last].e >= mapMs) held = true;

            double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
            // Cleanly fade out BPM within 680ms of last tap so breaks stay spotless
            if ((mapMs - evs[last].s) / clockRate > 680) return 0;

            int first = last;
            while (first > firstGp && last - first < 7 && (evs[last].s - evs[first - 1].s) / clockRate < 950)
                first--;
            int intervals = last - first;
            if (intervals <= 0) return 0;

            double spanReal = (evs[last].s - evs[first].s) / clockRate;
            if (spanReal < 25) return 0;
            double bpm = 30000.0 / (spanReal / intervals);
            return bpm > 420 ? 420 : bpm;
        }

        private static double Smooth(double cur, double target, double dtSec, double speed)
        {
            double a = 1.0 - Math.Exp(-dtSec * speed);
            double next = cur + (target - cur) * a;
            return Math.Abs(target - next) < 0.001 ? target : next;
        }

        public void RenderFrame(double mapMs, double dtSec, ref int hitHint, Stream outputStream)
        {
            // Smoothly hide ENTIRE HUD (including skin border!) as gameplay transitions to Results Screen
            double hudAlpha = 1.0;
            if (_c.fadeOnResults && _c.mapEnd > 0)
            {
                double fadeStart = _c.mapEnd + 220.0;
                double fadeDur = 440.0;
                if (mapMs >= fadeStart + fadeDur)
                {
                    outputStream.Write(_emptyBuf, 0, _emptyBuf.Length);
                    return;
                }
                if (mapMs > fadeStart)
                {
                    double u = 1.0 - (mapMs - fadeStart) / fadeDur;
                    hudAlpha = Math.Max(0.0, Math.Min(1.0, u * u * (3.0 - 2.0 * u)));
                }
            }

            hitHint = FindHitIndex(mapMs, hitHint);
            HitResult cur = (hitHint >= 0 && _c.hitResults != null) ? _c.hitResults[hitHint] : null;

            double tHp    = cur != null ? cur.hp : 1.0;
            int    tScore = cur != null ? cur.score : 0;
            double tAcc   = cur != null ? cur.acc : 100.0;
            int    tCombo = cur != null ? cur.combo : 0;
            double tUr    = cur != null ? cur.ur : 0.0;
            int    n300   = cur != null ? cur.n300 : 0;
            int    n100   = cur != null ? cur.n100 : 0;
            int    n50    = cur != null ? cur.n50 : 0;
            int    nMiss  = cur != null ? cur.nMiss : 0;
            int    nSb    = cur != null ? cur.sb : 0;
            int    tPp    = cur != null ? cur.pp : 0;
            int    tFcPp  = cur != null ? cur.fcPp : _c.fcFullPP;
            string grade  = DrawUtil.ComputeGrade(n300, n100, n50, nMiss);

            if (!_hasState)
            {
                _dispHp = tHp; _dispScore = tScore; _dispAcc = tAcc;
                _dispUr = tUr; _dispPp = tPp; _dispFcPp = tFcPp;
                _lastCombo = tCombo;
                _hasState = true;
            }
            else
            {
                _dispHp    = Smooth(_dispHp, tHp, dtSec, 9.0);
                _dispScore = Smooth(_dispScore, tScore, dtSec, 15.0);
                _dispAcc   = Smooth(_dispAcc, tAcc, dtSec, 11.0);
                _dispUr    = Smooth(_dispUr, tUr, dtSec, 8.0);
                _dispPp    = Smooth(_dispPp, tPp, dtSec, 10.0);
                _dispFcPp  = Smooth(_dispFcPp, tFcPp, dtSec, 9.0);

                // Combo punch ONLY on multiples of 100 (100x, 200x, 300x...)!
                if (tCombo >= 100 && (tCombo / 100) > (_lastCombo / 100))
                    _comboPunch = 1.0;
                else if (tCombo < _lastCombo)
                    _comboPunch = 0.0;

                _lastCombo = tCombo;
                _comboPunch *= Math.Exp(-dtSec * 9.5);
                if (_comboPunch < 0.002) _comboPunch = 0.0;
            }

            string scoreStr = DrawUtil.FormatScore((int)Math.Round(_dispScore));
            string accStr   = _dispAcc.ToString("0.00", CultureInfo.InvariantCulture) + "%";
            string comboStr = tCombo.ToString(CultureInfo.InvariantCulture) + "x";
            string urStr    = Math.Round(_dispUr).ToString(CultureInfo.InvariantCulture);
            string ppStr    = Math.Round(_dispPp).ToString(CultureInfo.InvariantCulture);
            string fcStr    = "/ " + Math.Round(_dispFcPp).ToString(CultureInfo.InvariantCulture) + "pp";

            _rollScore.Update(scoreStr, dtSec, tScore >= _dispScore ? 1 : -1);
            _rollAcc.Update(accStr, dtSec, tAcc >= _dispAcc ? 1 : -1);
            _rollCombo.Update(comboStr, dtSec, 1);
            _rollUr.Update(urStr, dtSec, tUr >= _dispUr ? 1 : -1);
            _rollPp.Update(ppStr, dtSec, tPp >= _dispPp ? 1 : -1);
            _rollFcPp.Update(fcStr, dtSec, tFcPp >= _dispFcPp ? 1 : -1);

            double mapSpan = Math.Max(1.0, _c.mapEnd - _c.mapStart);
            double progress = Math.Max(0.0, Math.Min(1.0, (mapMs - _c.mapStart) / mapSpan));

            using (var g = Graphics.FromImage(_canvas))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.Clear(Color.Transparent);

                // 0. Optional Skin Playfield Border (scorebar-bg.png) drawn cleanly behind HUD
                if (_skinBorderBmp != null)
                    g.DrawImageUnscaled(_skinBorderBmp, 0, 0);

                // 1. Top HP & Progress Bar + Telemetry (border-safe vertical offset!)
                if (_c.showHpBar)
                    DrawHpAndProgressBar(g, _dispHp, progress);

                if (_c.showTopBar)
                    DrawMinimalTopBar(g, GetBpmAt(mapMs), scoreStr, accStr, grade);

                // 2. Top-Left Borderless Strain Graph
                if (_c.showStrainGraph && _strainLit != null)
                    DrawMinimalStrainGraph(g, progress);

                // 3. Dedicated Hit Counter Row (100 / 50 / MISS / SB) cleanly separate from UR!
                if (_c.showHitCounter)
                    DrawHitCounterRow(g, n100, n50, nMiss, nSb);

                // 4. Right Key Visualizer + Live BPM
                if (_c.showKeyOverlay)
                    DrawMinimalKeys(g, mapMs, dtSec);

                // 5. Bottom Bar (Combo + UR-only + Transparent Hit Error Bar + PP / FC PP)
                if (_c.showCombo || _c.showHitError || _c.showUR || _c.showPP || _c.showFcPP)
                    DrawMinimalBottomBar(g, mapMs, dtSec, hitHint, comboStr, urStr, ppStr, fcStr);
            }

            var data = _canvas.LockBits(new Rectangle(0, 0, _w, _h), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
            try
            {
                int stride = data.Stride;
                if (stride == _w * 4)
                    Marshal.Copy(data.Scan0, _rowBuf, 0, _rowBuf.Length);
                else
                    for (int y = 0; y < _h; y++)
                        Marshal.Copy(IntPtr.Add(data.Scan0, y * stride), _rowBuf, y * _w * 4, _w * 4);
            }
            finally
            {
                _canvas.UnlockBits(data);
            }

            // Apply smooth Results Screen fade-out to premultiplied BGRA buffer
            if (hudAlpha < 0.999)
            {
                int scale = (int)Math.Round(hudAlpha * 256.0);
                for (int i = 0; i < _rowBuf.Length; i++)
                {
                    int v = _rowBuf[i];
                    if (v != 0) _rowBuf[i] = (byte)((v * scale) >> 8);
                }
            }

            outputStream.Write(_rowBuf, 0, _rowBuf.Length);
        }

        // Clearly visible sleek HP (left) & Progress (right) pill rail at top edge
        private void DrawHpAndProgressBar(Graphics g, double hp, double progress)
        {
            float padX = 24f * _s;
            float railY = 8f * _s;
            float railH = 6.5f * _s;
            float totalW = _w - padX * 2f;
            float halfW = totalW * 0.5f;
            float midX = _w * 0.5f;

            // Dark crisp track so HP bar is clearly visible on ANY beatmap background
            using (var track = DrawUtil.Capsule(new RectangleF(padX, railY, totalW, railH)))
            using (var trBg = new SolidBrush(Color.FromArgb(148, 8, 10, 14)))
            using (var trPen = new Pen(Color.FromArgb(62, 255, 255, 255), 1.0f * _s))
            {
                g.FillPath(trBg, track);
                g.DrawPath(trPen, track);

                var oldClip = g.Clip;
                g.SetClip(track, CombineMode.Intersect);

                // Left half: HP (grows left -> center)
                float hpClamped = (float)Math.Max(0.0, Math.Min(1.0, hp));
                float hpW = Math.Max(4f * _s, halfW * hpClamped);
                Color hpColEnd = hpClamped < 0.25f ? Color.FromArgb(255, 248, 112, 106) : Color.FromArgb(255, 246, 250, 255);
                Color hpColStart = hpClamped < 0.25f ? Color.FromArgb(170, 224, 72, 68) : Color.FromArgb(145, 172, 206, 255);
                using (var hpBr = new LinearGradientBrush(new RectangleF(padX, railY, halfW, railH), hpColStart, hpColEnd, LinearGradientMode.Horizontal))
                    g.FillRectangle(hpBr, padX, railY, hpW, railH);

                // Right half: Map progress (grows right -> center)
                float prW = Math.Max(3f * _s, halfW * (float)progress);
                using (var prBr = new LinearGradientBrush(new RectangleF(midX, railY, halfW, railH),
                    Color.FromArgb(245, 240, 246, 255), Color.FromArgb(130, 178, 206, 248), LinearGradientMode.Horizontal))
                {
                    g.FillRectangle(prBr, padX + totalW - prW, railY, prW, railH);
                }

                // Subtle center divider tick
                using (var midBr = new SolidBrush(Color.FromArgb(170, 255, 255, 255)))
                    g.FillRectangle(midBr, midX - 1f * _s, railY, 2f * _s, railH);

                g.Clip = oldClip;
            }
        }

        // 1. Minimal Ghost Top Telemetry (border-safe Y so border lines NEVER slice through text!)
        private void DrawMinimalTopBar(Graphics g, double bpm, string scoreStr, string accStr, string grade)
        {
            float cx = _w / 2f;
            float leftEdge = cx - 410f * _s;
            float rightEdge = cx + 410f * _s;
            // Clear both playfield border (~26px) and rektygon skin border (~46px) when a border is active!
            float cy = _c.hasPlayfieldBorder ? 62f * _s : 34f * _s;

            // Left: Star + SR + BPM
            using (var sp = DrawUtil.StarPath(leftEdge + 9f * _s, cy, 8.8f * _s, 3.8f * _s))
            using (var sSh = new SolidBrush(Color.FromArgb(140, 0, 0, 0)))
            using (var sBr = new SolidBrush(Color.FromArgb(250, 248, 250, 255)))
            {
                g.TranslateTransform(0, 1.3f * _s); g.FillPath(sSh, sp); g.TranslateTransform(0, -1.3f * _s);
                g.FillPath(sBr, sp);
            }

            _tc.Draw(g, _c.stars.ToString("0.00", CultureInfo.InvariantCulture), FontStyle.Bold, 22f * _s,
                leftEdge + 24f * _s, cy, -1, Color.FromArgb(252, 248, 250, 255), 160);

            _tc.Draw(g, Math.Round(bpm).ToString(CultureInfo.InvariantCulture) + " bpm", FontStyle.Regular, 19.5f * _s,
                leftEdge + 100f * _s, cy, -1, Color.FromArgb(220, 232, 238, 248), 150);

            // Right: Smoothly Rolling Score + Accuracy + Grade
            if (_c.showScore)
            {
                _tc.Draw(g, grade, FontStyle.Bold, 24f * _s, rightEdge - 14f * _s, cy, 0, DrawUtil.GradeColor(grade), 160);

                float accRight = rightEdge - 42f * _s;
                _rollAcc.Draw(g, _tc, accStr, FontStyle.Regular, 20f * _s, accRight, cy, 1, Color.FromArgb(236, 236, 242, 250), 150);

                float scoreRight = accRight - _rollAcc.MeasureWidth(accStr, 20f * _s) - 24f * _s;
                _rollScore.Draw(g, _tc, scoreStr, FontStyle.Bold, 23f * _s, scoreRight, cy, 1, Color.FromArgb(252, 250, 252, 255), 160);
            }
        }

        // 2. Borderless Minimal Ghost Strain Graph
        private void DrawMinimalStrainGraph(Graphics g, double progress)
        {
            float splitX = _strainPlotRect.X + _strainPlotRect.Width * (float)progress;
            var oldClip = g.Clip;

            g.SetClip(new RectangleF(splitX, _strainPlotRect.Y, _strainPlotRect.Right - splitX + 2f, _strainPlotRect.Height + 2f));
            g.DrawImage(_strainDim, _strainPlotRect);

            g.SetClip(new RectangleF(_strainPlotRect.X, _strainPlotRect.Y, splitX - _strainPlotRect.X, _strainPlotRect.Height + 2f));
            g.DrawImage(_strainLit, _strainPlotRect);

            g.Clip = oldClip;

            using (var phPen = new Pen(Color.FromArgb(215, 255, 255, 255), 1.4f * _s))
                g.DrawLine(phPen, splitX, _strainPlotRect.Y + 3f * _s, splitX, _strainPlotRect.Bottom);

            float ly = _strainPlotRect.Bottom + 14f * _s;
            DrawLegendItem(g, 26f * _s, ly, Color.FromArgb(255, 106, 206, 112), "aim");
            DrawLegendItem(g, 96f * _s, ly, Color.FromArgb(255, 236, 240, 246), "speed");
            DrawLegendItem(g, 180f * _s, ly, Color.FromArgb(255, 232, 82, 74), "reading");
        }

        private void DrawLegendItem(Graphics g, float x, float cy, Color col, string text)
        {
            using (var pill = DrawUtil.Capsule(new RectangleF(x, cy - 2.6f * _s, 14f * _s, 5.2f * _s)))
            using (var br = new SolidBrush(col))
                g.FillPath(br, pill);

            _tc.Draw(g, text, FontStyle.Regular, 13f * _s, x + 19f * _s, cy, -1, Color.FromArgb(224, 228, 234, 244), 130);
        }

        // 3. Dedicated Hit Counter Block (100 / 50 / MISS / SB) — cleanly separate from UR!
        private void DrawHitCounterRow(Graphics g, int n100, int n50, int nMiss, int nSb)
        {
            float startX = 26f * _s;
            float baseY = (_c.showStrainGraph && _strainLit != null) ? (_strainPlotRect.Bottom + 44f * _s) : 96f * _s;
            float colW = 64f * _s;

            DrawStatColumn(g, startX + colW * 0f, baseY, "100",  n100,  Color.FromArgb(255, 110, 232, 136));
            DrawStatColumn(g, startX + colW * 1f, baseY, "50",   n50,   Color.FromArgb(255, 245, 196, 81));
            DrawStatColumn(g, startX + colW * 2f, baseY, "MISS", nMiss, Color.FromArgb(255, 242, 107, 100));
            DrawStatColumn(g, startX + colW * 3f, baseY, "SB",   nSb,   Color.FromArgb(255, 214, 140, 255));
        }

        private void DrawStatColumn(Graphics g, float x, float topY, string lbl, int val, Color accent)
        {
            int lblA = val > 0 ? 228 : 135;
            int valA = val > 0 ? 252 : 120;

            using (var dotBr = new SolidBrush(Color.FromArgb(lblA, accent.R, accent.G, accent.B)))
                g.FillEllipse(dotBr, x, topY + 2f * _s, 5.5f * _s, 5.5f * _s);

            _tc.Draw(g, lbl, FontStyle.Bold, 11.5f * _s, x + 9f * _s, topY + 4.5f * _s, -1,
                Color.FromArgb(lblA, accent.R, accent.G, accent.B), 135);

            _tc.Draw(g, val.ToString(CultureInfo.InvariantCulture), FontStyle.Bold, 20f * _s, x, topY + 24f * _s, -1,
                Color.FromArgb(valA, 248, 250, 255), 150);
        }

        // 4. Snappy Exact-Sync Right Key Visualizer + Live BPM + Rolling Key Counters
        private void DrawMinimalKeys(Graphics g, double mapMs, double dtSec)
        {
            float laneW = 248f * _s;
            float laneH = 38f * _s;
            float gap = 10f * _s;
            float rightEdge = _w - 78f * _s;
            float laneX = rightEdge - laneW;
            float topY = _h * 0.45f;

            DrawKeyLane(g, _c.k1Events, mapMs, dtSec, ref _dispBpm1, _rollK1, laneX, topY, laneW, laneH, "k1");
            DrawKeyLane(g, _c.k2Events, mapMs, dtSec, ref _dispBpm2, _rollK2, laneX, topY + laneH + gap, laneW, laneH, "k2");
        }

        private void DrawKeyLane(Graphics g, KeyEvent[] evs, double mapMs, double dtSec, ref double dispBpm, OdometerRoller roller, float x, float y, float w, float h, string label)
        {
            int count;
            bool held;
            double rawBpm = ComputeKeyBpm(evs, mapMs, out count, out held);
            dispBpm = rawBpm >= 25 ? Smooth(dispBpm < 25 ? rawBpm : dispBpm, rawBpm, dtSec, 9.5) : Smooth(dispBpm, 0, dtSec, 8.5);

            string cntStr = count.ToString(CultureInfo.InvariantCulture);
            roller.Update(cntStr, dtSec, 1);

            double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
            // Snappy 1050ms window so fast bursts separate cleanly!
            double windowMapMs = 1050.0 * clockRate;

            if (evs != null && evs.Length > 0)
            {
                double minVisible = mapMs - windowMapMs;
                int lo = 0, hi = evs.Length - 1, idx = -1;
                while (lo <= hi)
                {
                    int mid = (lo + hi) >> 1;
                    if (evs[mid].s <= mapMs) { idx = mid; lo = mid + 1; }
                    else hi = mid - 1;
                }
                for (int i = idx; i >= 0; i--)
                {
                    var ev = evs[i];
                    if (ev.e < minVisible) break;
                    if (ev.e < _keyCountStartMs) break;
                    double ce = Math.Min(mapMs, ev.e);
                    double cs = Math.Max(minVisible, ev.s);
                    float xRight = x + w - (float)((mapMs - ce) / windowMapMs) * w;
                    float xLeft  = x + w - (float)((mapMs - cs) / windowMapMs) * w;
                    float bw = Math.Max(11f * _s, xRight - xLeft);
                    xLeft = xRight - bw;
                    if (xLeft < x) { bw -= (x - xLeft); xLeft = x; }
                    if (bw < 3f) continue;

                    float normPos = Math.Max(0f, Math.Min(1f, (xRight - x) / w));
                    float tFade = normPos < 0.55f ? (normPos / 0.55f) : 1f;
                    int alpha = (int)(185 * tFade * tFade * (3f - 2f * tFade));
                    if (alpha < 6) continue;

                    using (var p = DrawUtil.RoundedRect(new RectangleF(xLeft, y + 3f * _s, bw, h - 6f * _s), 6f * _s))
                    using (var br = new SolidBrush(Color.FromArgb(alpha, 206, 216, 232)))
                        g.FillPath(br, p);
                }
            }

            float barX = x + w + 8f * _s;
            float barW = 6f * _s;
            var barRect = new RectangleF(barX, y + 3f * _s, barW, h - 6f * _s);
            if (held)
            {
                using (var gl = DrawUtil.Capsule(new RectangleF(barRect.X - 2.5f * _s, barRect.Y - 2f * _s, barRect.Width + 5f * _s, barRect.Height + 4f * _s)))
                using (var glBr = new SolidBrush(Color.FromArgb(80, 255, 255, 255)))
                    g.FillPath(glBr, gl);
            }
            using (var bp = DrawUtil.Capsule(barRect))
            using (var bBr = new SolidBrush(held ? Color.FromArgb(255, 255, 255, 255) : Color.FromArgb(135, 208, 216, 228)))
                g.FillPath(bBr, bp);

            if (_c.showTapBpm && dispBpm >= 25)
            {
                int a = (int)(Math.Min(1.0, (dispBpm - 25) / 20.0) * 252);
                string bpmText = Math.Round(dispBpm).ToString(CultureInfo.InvariantCulture) + "bpm";
                _tc.Draw(g, bpmText, FontStyle.Bold, 16.5f * _s, x + w - 8f * _s, y + h * 0.5f, 1, Color.FromArgb(a, 255, 255, 255), 165);
            }

            float txtX = barX + barW + 10f * _s;
            roller.Draw(g, _tc, cntStr, FontStyle.Bold, 15.5f * _s, txtX, y + 11.5f * _s, -1, Color.FromArgb(250, 246, 248, 252), 135);
            _tc.Draw(g, label, FontStyle.Regular, 13.5f * _s, txtX, y + 28f * _s, -1, Color.FromArgb(205, 200, 208, 220), 115);
        }

        // 5. Minimal Ghost Bottom Bar: Border-safe Combo (100x-only bounce) + Clean UR-only + Transparent Hit Error Bar + Dynamic PP / FC PP
        private void DrawMinimalBottomBar(
            Graphics g, double mapMs, double dtSec, int hitIdx,
            string comboStr, string urStr, string ppStr, string fcStr)
        {
            float cx = _w / 2f;
            // Lift cleanly above bottom border line when playfield or skin border is enabled!
            float lift = _c.hasPlayfieldBorder ? 26f * _s : 0f;
            float baseY = _h - 36f * _s - lift;

            // Left: Pure Floating Rolling Combo (pops ONLY on 100x, 200x, 300x...)
            if (_c.showCombo)
            {
                float punchScale = 1f + (float)(_comboPunch * 0.14);
                float comboSize = 30f * _s * punchScale;
                _rollCombo.Draw(g, _tc, comboStr, FontStyle.Bold, comboSize, cx - 188f * _s, baseY, 1, Color.FromArgb(252, 250, 252, 255), 170);
            }

            // Right: Pure Floating Rolling PP + Dynamic Rolling FC PP
            if (_c.showPP || _c.showFcPP)
            {
                float px = cx + 188f * _s;
                if (_c.showPP && _c.showFcPP)
                {
                    _rollPp.Draw(g, _tc, ppStr, FontStyle.Bold, 28f * _s, px, baseY, -1, Color.FromArgb(252, 250, 252, 255), 170);
                    float ppW = _rollPp.MeasureWidth(ppStr, 28f * _s);
                    _rollFcPp.Draw(g, _tc, fcStr, FontStyle.Regular, 18.5f * _s, px + ppW + 7f * _s, baseY + 3f * _s, -1, Color.FromArgb(196, 212, 220, 234), 150);
                }
                else if (_c.showPP)
                {
                    _rollPp.Draw(g, _tc, ppStr + "pp", FontStyle.Bold, 28f * _s, px, baseY, -1, Color.FromArgb(252, 250, 252, 255), 170);
                }
                else
                {
                    _rollFcPp.Draw(g, _tc, fcStr.TrimStart('/', ' '), FontStyle.Bold, 26f * _s, px, baseY, -1, Color.FromArgb(252, 250, 252, 255), 170);
                }
            }

            // Center: Clean UR ALONE above the Hit Error Bar (Miss/100/50/SB are in their own dedicated row!)
            if (_c.showUR)
            {
                float urTop = _h - 72f * _s - lift;
                _tc.Draw(g, "UR", FontStyle.Bold, 11.5f * _s, cx, urTop + 5f * _s, 0, Color.FromArgb(200, 208, 218, 232), 145);
                _rollUr.Draw(g, _tc, urStr, FontStyle.Bold, 19.5f * _s, cx, urTop + 23f * _s, 0, Color.FromArgb(252, 250, 252, 255), 155);
            }

            // Center: Slim 100% Transparent-Background Hit Error Bar + Smooth Gliding Mean Triangle
            if (_c.showHitError)
            {
                float barW = 300f * _s;
                float barH = 5.5f * _s;
                float bx = cx - barW / 2f;
                float by = _h - 34f * _s - lift;

                double w50 = Math.Max(40.0, _c.w50 > 0 ? _c.w50 : 120.0);
                double w100 = Math.Max(20.0, _c.w100 > 0 ? _c.w100 : 80.0);
                double w300 = Math.Max(10.0, _c.w300 > 0 ? _c.w300 : 35.0);

                using (var p50 = DrawUtil.Capsule(new RectangleF(bx, by, barW, barH)))
                using (var b50 = new SolidBrush(Color.FromArgb(236, 242, 201, 76)))
                using (var b100 = new SolidBrush(Color.FromArgb(242, 76, 217, 100)))
                using (var b300 = new SolidBrush(Color.FromArgb(248, 50, 184, 255)))
                {
                    g.FillPath(b50, p50);
                    float w100Px = barW * (float)Math.Min(1.0, w100 / w50);
                    g.FillRectangle(b100, cx - w100Px / 2f, by, w100Px, barH);
                    float w300Px = barW * (float)Math.Min(1.0, w300 / w50);
                    g.FillRectangle(b300, cx - w300Px / 2f, by, w300Px, barH);
                }

                double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
                double fadeWindow = 3500.0 * clockRate;
                double meanSum = 0;
                int meanCnt = 0;

                if (_c.hitResults != null && hitIdx >= 0)
                {
                    for (int i = hitIdx; i >= 0 && i > hitIdx - 48; i--)
                    {
                        var hr = _c.hitResults[i];
                        if (mapMs - hr.t > fadeWindow) break;
                        if (!hr.err.HasValue) continue;
                        double err = hr.err.Value;
                        meanSum += err; meanCnt++;

                        float age = (float)((mapMs - hr.t) / fadeWindow);
                        int alpha = (int)((1f - age) * 215);
                        if (alpha < 10) continue;

                        float norm = (float)Math.Max(-1.0, Math.Min(1.0, err / w50));
                        float tx = cx + norm * (barW / 2f);
                        Color tc = Math.Abs(err) <= w300 ? Color.FromArgb(alpha, 128, 228, 255)
                            : Math.Abs(err) <= w100 ? Color.FromArgb(alpha, 118, 236, 138)
                            : Color.FromArgb(alpha, 250, 210, 92);
                        using (var tb = new SolidBrush(tc))
                            g.FillRectangle(tb, tx - 1.2f * _s, by - 5.5f * _s, 2.4f * _s, barH + 11f * _s);
                    }
                }

                using (var cTick = new SolidBrush(Color.FromArgb(250, 255, 255, 255)))
                    g.FillRectangle(cTick, cx - 1.2f * _s, by - 6f * _s, 2.4f * _s, barH + 12f * _s);

                double targetMean = meanCnt > 0 ? Math.Max(-1.0, Math.Min(1.0, (meanSum / meanCnt) / w50)) : 0.0;
                _dispMeanErr = Smooth(_dispMeanErr, targetMean, dtSec, 9.0);
                float px = cx + (float)_dispMeanErr * (barW / 2f);
                var tri = new[] {
                    new PointF(px, by + barH + 3f * _s),
                    new PointF(px - 5.5f * _s, by + barH + 11f * _s),
                    new PointF(px + 5.5f * _s, by + barH + 11f * _s),
                };
                using (var tBr = new SolidBrush(Color.FromArgb(250, 248, 250, 255)))
                    g.FillPolygon(tBr, tri);
            }
        }

        public void Dispose()
        {
            _canvas.Dispose();
            if (_skinBorderBmp != null) _skinBorderBmp.Dispose();
            if (_strainLit != null) _strainLit.Dispose();
            if (_strainDim != null) _strainDim.Dispose();
            _tc.Dispose();
            if (_ownsFamily) _ff.Dispose();
            _pfc.Dispose();
        }
    }

    internal static class Program
    {
        private static int Main(string[] args)
        {
            if (args.Length < 1 || !File.Exists(args[0]))
            {
                Console.Error.WriteLine("Usage: overlay-render.exe <timeline.json>");
                return 1;
            }

            var ser = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
            var cfg = ser.Deserialize<OverlayConfig>(File.ReadAllText(args[0]));
            int fps = Math.Max(15, cfg.fps > 0 ? cfg.fps : 60);
            int totalFrames = Math.Max(1, (int)Math.Ceiling(cfg.durationSec * fps));
            double clockRate = cfg.clockRate > 0 ? cfg.clockRate : 1.0;
            double dtSec = 1.0 / fps;

            using (var renderer = new MinimalGhostRenderer(cfg))
            using (var stdout = Console.OpenStandardOutput())
            {
                int hitHint = -1;
                for (int f = 0; f < totalFrames; f++)
                {
                    double videoSec = (double)f / fps;
                    double mapMs = cfg.startMapMs + videoSec * 1000.0 * clockRate;
                    renderer.RenderFrame(mapMs, dtSec, ref hitHint, stdout);
                }
                stdout.Flush();
            }
            return 0;
        }
    }
}
