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

    public sealed class LocalRecord
    {
        public string player { get; set; }
        public int score { get; set; }
        public int maxCombo { get; set; }
        public double acc { get; set; }
        public bool isCurrent { get; set; }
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
        public string fontsDir { get; set; }
        public string skinBorderPath { get; set; }
        public string rankingSpritePath { get; set; }
        public string bgPath { get; set; }
        public bool showResultsScreen { get; set; }

        public string mapTitle { get; set; }
        public string mapVersion { get; set; }
        public string mapCreator { get; set; }
        public string playerName { get; set; }
        public string playedAt { get; set; }
        public string[] modsList { get; set; }
        public int finalMaxCombo { get; set; }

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
        public bool showRecords { get; set; }
        public bool showPP { get; set; }
        public bool showFcPP { get; set; }

        public LocalRecord[] localRecords { get; set; }
        public double[] aimStrains { get; set; }
        public double[] speedStrains { get; set; }
        public double[] readingStrains { get; set; }
        public BpmPoint[] bpmPoints { get; set; }
        public KeyEvent[] k1Events { get; set; }
        public KeyEvent[] k2Events { get; set; }
        public HitResult[] hitResults { get; set; }
    }

    internal enum FontWeight
    {
        Regular = 0,
        Medium = 1,
        SemiBold = 2,
        Bold = 3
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
                case "S":  return Color.FromArgb(255, 255, 200, 62);
                case "A":  return Color.FromArgb(255, 110, 232, 136);
                case "B":  return Color.FromArgb(255, 102, 184, 255);
                case "C":  return Color.FromArgb(255, 198, 138, 255);
                default:   return Color.FromArgb(255, 242, 107, 100);
            }
        }

        public static Color GradeColorTop(string g)
        {
            switch (g)
            {
                case "SS": return Color.FromArgb(255, 255, 244, 165);
                case "S":  return Color.FromArgb(255, 255, 130, 48);
                case "A":  return Color.FromArgb(255, 145, 248, 165);
                case "B":  return Color.FromArgb(255, 132, 206, 255);
                case "C":  return Color.FromArgb(255, 218, 162, 255);
                default:   return Color.FromArgb(255, 255, 128, 122);
            }
        }

        public static Color GradeColorBot(string g)
        {
            switch (g)
            {
                case "SS": return Color.FromArgb(255, 235, 182, 42);
                case "S":  return Color.FromArgb(255, 255, 206, 54);
                case "A":  return Color.FromArgb(255, 62, 198, 92);
                case "B":  return Color.FromArgb(255, 58, 138, 238);
                case "C":  return Color.FromArgb(255, 152, 82, 230);
                default:   return Color.FromArgb(255, 212, 56, 52);
            }
        }
    }

    // 4x Supersampled Static-TTF Text Cache:
    // Uses TRUE static Inter TTFs (Regular / Medium / SemiBold / Bold) -> ZERO variable-font distortion,
    // uniform crisp stems at 11px..96px, and 4x -> 1x HighQualityBicubic anti-aliasing!
    internal sealed class SmoothTextCache : IDisposable
    {
        public sealed class Sprite
        {
            public Bitmap Bmp;
            public float CenterX;
            public float CenterY;
            public float InkW;
        }

        private const int SS = 4;
        private readonly PrivateFontCollection[] _pfcs = new PrivateFontCollection[4];
        private readonly FontFamily[] _fams = new FontFamily[4];
        private readonly FontStyle[] _styles = new FontStyle[4];
        private readonly bool[] _ownsFam = new bool[4];
        private readonly Dictionary<string, Sprite> _cache = new Dictionary<string, Sprite>();
        private readonly StringFormat _sf;

        public SmoothTextCache(string fontsDir)
        {
            string[] files = { "Inter-Regular.ttf", "Inter-Medium.ttf", "Inter-SemiBold.ttf", "Inter-Bold.ttf" };
            FontStyle[] fbStyles = { FontStyle.Regular, FontStyle.Regular, FontStyle.Bold, FontStyle.Bold };

            for (int i = 0; i < 4; i++)
            {
                FontFamily loaded = null;
                if (!string.IsNullOrWhiteSpace(fontsDir))
                {
                    string fp = Path.Combine(fontsDir, files[i]);
                    if (File.Exists(fp))
                    {
                        try
                        {
                            _pfcs[i] = new PrivateFontCollection();
                            _pfcs[i].AddFontFile(fp);
                            if (_pfcs[i].Families.Length > 0) loaded = _pfcs[i].Families[0];
                        }
                        catch { }
                    }
                }
                if (loaded != null)
                {
                    _fams[i] = loaded;
                    // Static TTF files contain their exact weight as Regular (or Bold for Bold file)
                    _styles[i] = loaded.IsStyleAvailable(FontStyle.Regular) ? FontStyle.Regular : FontStyle.Bold;
                    _ownsFam[i] = false;
                }
                else
                {
                    _fams[i] = new FontFamily("Segoe UI");
                    _styles[i] = fbStyles[i];
                    _ownsFam[i] = true;
                }
            }

            _sf = new StringFormat(StringFormat.GenericTypographic)
            {
                Alignment = StringAlignment.Near,
                LineAlignment = StringAlignment.Near,
                FormatFlags = StringFormatFlags.NoClip | StringFormatFlags.NoWrap | StringFormatFlags.MeasureTrailingSpaces
            };
        }

        public FontFamily BoldFamily { get { return _fams[(int)FontWeight.Bold]; } }
        public FontStyle BoldStyle { get { return _styles[(int)FontWeight.Bold]; } }

        private Sprite GetOrCreate(string text, FontWeight w, float pxSize, Color baseRgb, int shadowAlpha)
        {
            int wi = (int)w;
            int szQ = (int)Math.Round(pxSize * 4f);
            float sz = Math.Max(6f, szQ / 4f);
            string key = string.Concat(text, "|", wi, "|", szQ, "|", baseRgb.R, ",", baseRgb.G, ",", baseRgb.B, "|", shadowAlpha);

            Sprite sp;
            if (_cache.TryGetValue(key, out sp)) return sp;
            if (_cache.Count > 1600) ClearOldest();

            var ff = _fams[wi];
            var st = _styles[wi];
            float hiSz = sz * SS;

            using (var gp = new GraphicsPath(FillMode.Winding))
            {
                gp.AddString(text, ff, (int)st, hiSz, new PointF(0f, 0f), _sf);
                gp.FillMode = FillMode.Winding;
                RectangleF gb = gp.GetBounds();
                if (gb.Width < 0.5f || gb.Height < 0.5f)
                {
                    sp = new Sprite { Bmp = new Bitmap(2, 2, PixelFormat.Format32bppPArgb), CenterX = 1f, CenterY = 1f, InkW = 0f };
                    _cache[key] = sp;
                    return sp;
                }

                float padHi = Math.Max(14f, hiSz * 0.22f);
                float em = ff.GetEmHeight(st);
                float ascHi = hiSz * (ff.GetCellAscent(st) / em);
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
                        float dy = Math.Max(3.2f, hiSz * 0.06f);
                        float blur = Math.Max(2.0f, hiSz * 0.035f);
                        int aCore = (int)(shadowAlpha * 0.50f);
                        int aHalo = (int)(shadowAlpha * 0.22f);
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
        public float Draw(Graphics g, string text, FontWeight w, float pxSize, float anchorX, float centerY, int align, Color color, int shadowAlpha = 145)
        {
            if (string.IsNullOrEmpty(text) || color.A < 4) return 0f;
            var sp = GetOrCreate(text, w, pxSize, color, shadowAlpha);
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
            return sp.InkW;
        }

        public float MeasureWidth(string text, FontWeight w, float pxSize, Color color, int shadowAlpha = 145)
        {
            if (string.IsNullOrEmpty(text)) return 0f;
            return GetOrCreate(text, w, pxSize, color, shadowAlpha).InkW;
        }

        public void Dispose()
        {
            foreach (var kv in _cache) kv.Value.Bmp.Dispose();
            _cache.Clear();
            _sf.Dispose();
            for (int i = 0; i < 4; i++)
            {
                if (_ownsFam[i] && _fams[i] != null) _fams[i].Dispose();
                if (_pfcs[i] != null) _pfcs[i].Dispose();
            }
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

        private readonly SmoothTextCache _tc;
        private readonly Bitmap _skinBorderBmp;
        private readonly Bitmap _strainLit;
        private readonly Bitmap _strainDim;
        private readonly RectangleF _strainPlotRect;
        private readonly Bitmap _resultsBaked;
        private readonly double _keyCountStartMs;

        // cpol CountUp-style smooth animated values (silky ease-out, natural kerning!)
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
        private double _fcRevealAlpha = 0.0;
        private int _lastCombo = 0;
        private double _comboPunch = 0.0;

        public MinimalGhostRenderer(OverlayConfig cfg)
        {
            _c = cfg;
            _w = Math.Max(320, cfg.width > 0 ? cfg.width : 1920);
            _h = Math.Max(180, cfg.height > 0 ? cfg.height : 1080);
            _s = _w / 1920f;

            _canvas = new Bitmap(_w, _h, PixelFormat.Format32bppPArgb);
            _rowBuf = new byte[_w * _h * 4];
            _emptyBuf = new byte[_w * _h * 4];

            _tc = new SmoothTextCache(cfg.fontsDir);
            _keyCountStartMs = Math.Max(0.0, _c.mapStart - 250.0);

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

            // Strain graph cleanly below the top-left monochrome HP bar
            float strainTop = _c.showHpBar ? 48f * _s : 24f * _s;
            _strainPlotRect = new RectangleF(24f * _s, strainTop, 260f * _s, 88f * _s);
            if (_c.showStrainGraph && _c.aimStrains != null && _c.aimStrains.Length > 1)
            {
                _strainLit = BakeStrainBitmap((int)Math.Ceiling(_strainPlotRect.Width), (int)Math.Ceiling(_strainPlotRect.Height), true);
                _strainDim = BakeStrainBitmap((int)Math.Ceiling(_strainPlotRect.Width), (int)Math.Ceiling(_strainPlotRect.Height), false);
            }

            if (_c.showResultsScreen)
            {
                _resultsBaked = BakeMinimalResultsScreen();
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

        // Pre-bake our Minimalist Monochrome (ЧБ) Results Screen with the user's real skin grade letter!
        private Bitmap BakeMinimalResultsScreen()
        {
            var bmp = new Bitmap(_w, _h, PixelFormat.Format32bppPArgb);
            HitResult last = (_c.hitResults != null && _c.hitResults.Length > 0) ? _c.hitResults[_c.hitResults.Length - 1] : null;
            int n300 = last != null ? last.n300 : 0;
            int n100 = last != null ? last.n100 : 0;
            int n50  = last != null ? last.n50 : 0;
            int nMiss = last != null ? last.nMiss : 0;
            int nSb   = last != null ? last.sb : 0;
            int score = last != null ? last.score : 0;
            double acc = last != null ? last.acc : 100.0;
            double ur  = last != null ? last.ur : 0.0;
            int pp     = last != null ? last.pp : 0;
            int fcPp   = last != null ? last.fcPp : _c.fcFullPP;
            int maxC   = _c.finalMaxCombo > 0 ? _c.finalMaxCombo : (last != null ? last.combo : 0);
            string grade = DrawUtil.ComputeGrade(n300, n100, n50, nMiss);

            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;

                // 1. Clean dimmed beatmap background (100% opaque so danser's ugly 2008 purple panel never bleeds through!)
                g.Clear(Color.FromArgb(255, 11, 12, 15));
                if (!string.IsNullOrWhiteSpace(_c.bgPath) && File.Exists(_c.bgPath))
                {
                    try
                    {
                        using (var bg = new Bitmap(_c.bgPath))
                        {
                            float ir = (float)bg.Width / Math.Max(1, bg.Height);
                            float cr = (float)_w / _h;
                            float dw = _w, dh = _h, dx = 0, dy = 0;
                            if (ir > cr) { dw = _h * ir; dx = (_w - dw) * 0.5f; }
                            else { dh = _w / ir; dy = (_h - dh) * 0.5f; }
                            g.DrawImage(bg, dx, dy, dw, dh);
                        }
                    }
                    catch { }
                }

                // Deep refined monochrome gradient veil
                using (var veil = new LinearGradientBrush(new Rectangle(0, 0, _w, _h),
                    Color.FromArgb(228, 10, 11, 14), Color.FromArgb(196, 12, 13, 16), LinearGradientMode.Horizontal))
                {
                    g.FillRectangle(veil, 0, 0, _w, _h);
                }

                // Top header bar (subtle monochrome strip)
                using (var topBr = new SolidBrush(Color.FromArgb(135, 6, 7, 10)))
                    g.FillRectangle(topBr, 0, 0, _w, 132f * _s);
                using (var topLn = new Pen(Color.FromArgb(32, 255, 255, 255), 1f * _s))
                    g.DrawLine(topLn, 0, 132f * _s, _w, 132f * _s);

                float padX = 88f * _s;
                string titleLine = string.IsNullOrEmpty(_c.mapVersion)
                    ? (_c.mapTitle ?? "")
                    : string.Concat(_c.mapTitle ?? "", "  [", _c.mapVersion, "]");
                if (titleLine.Length > 76) titleLine = titleLine.Substring(0, 74) + "…";

                _tc.Draw(g, titleLine, FontWeight.Bold, 31f * _s, padX, 48f * _s, -1, Color.FromArgb(252, 248, 250, 255), 130);

                string subLine = string.Concat(
                    !string.IsNullOrEmpty(_c.mapCreator) ? ("Beatmap by " + _c.mapCreator + "   ·   ") : "",
                    "Played by ", _c.playerName ?? "Player",
                    "   ·   ★ ", _c.stars.ToString("0.00", CultureInfo.InvariantCulture));
                _tc.Draw(g, subLine, FontWeight.Regular, 17f * _s, padX, 92f * _s, -1, Color.FromArgb(172, 212, 218, 228), 90);

                // Clean monochrome mod pills on top-right (ZERO Lazer!)
                if (_c.modsList != null && _c.modsList.Length > 0)
                {
                    float mx = _w - padX;
                    for (int i = _c.modsList.Length - 1; i >= 0; i--)
                    {
                        string m = _c.modsList[i];
                        if (string.IsNullOrEmpty(m) || m == "Lazer" || m == "CL") continue;
                        float mw = 54f * _s, mh = 32f * _s;
                        mx -= mw;
                        using (var mp = DrawUtil.RoundedRect(new RectangleF(mx, 48f * _s, mw, mh), 8f * _s))
                        using (var mb = new SolidBrush(Color.FromArgb(46, 255, 255, 255)))
                        using (var mPen = new Pen(Color.FromArgb(72, 255, 255, 255), 1f * _s))
                        {
                            g.FillPath(mb, mp);
                            g.DrawPath(mPen, mp);
                        }
                        _tc.Draw(g, m, FontWeight.SemiBold, 16f * _s, mx + mw * 0.5f, 64f * _s, 0, Color.FromArgb(245, 245, 248, 252), 80);
                        mx -= 10f * _s;
                    }
                }

                // 2. Left Column: Minimalist Monochrome Cardless Telemetry
                float lx = padX;
                float y0 = 205f * _s;

                _tc.Draw(g, "SCORE", FontWeight.SemiBold, 13f * _s, lx, y0, -1, Color.FromArgb(135, 200, 206, 216), 60);
                _tc.Draw(g, DrawUtil.FormatScore(score), FontWeight.Bold, 64f * _s, lx, y0 + 50f * _s, -1, Color.FromArgb(255, 250, 252, 255), 160);

                // Thin monochrome divider
                using (var div = new Pen(Color.FromArgb(34, 255, 255, 255), 1f * _s))
                    g.DrawLine(div, lx, y0 + 112f * _s, lx + 640f * _s, y0 + 112f * _s);

                // 4-column Monochrome Hit Counts (300 / 100 / 50 / MISS)
                float hy = y0 + 150f * _s;
                float colStep = 160f * _s;
                DrawResultStatCol(g, lx + colStep * 0, hy, "300",  n300 + "x",  Color.FromArgb(235, 240, 244, 250));
                DrawResultStatCol(g, lx + colStep * 1, hy, "100",  n100 + "x",  Color.FromArgb(215, 218, 224, 232));
                DrawResultStatCol(g, lx + colStep * 2, hy, "50",   n50 + "x",   Color.FromArgb(185, 194, 202, 212));
                DrawResultStatCol(g, lx + colStep * 3, hy, "MISS", nMiss + "x", nMiss > 0 ? Color.FromArgb(242, 240, 128, 124) : Color.FromArgb(150, 180, 186, 196));

                using (var div2 = new Pen(Color.FromArgb(28, 255, 255, 255), 1f * _s))
                    g.DrawLine(div2, lx, hy + 86f * _s, lx + 640f * _s, hy + 86f * _s);

                // Combo / Accuracy / UR row
                float my = hy + 124f * _s;
                DrawResultStatCol(g, lx + 0f,         my, "MAX COMBO", maxC + "x", Color.FromArgb(250, 248, 250, 255));
                DrawResultStatCol(g, lx + 215f * _s,  my, "ACCURACY",  acc.ToString("0.00", CultureInfo.InvariantCulture) + "%", Color.FromArgb(250, 248, 250, 255));
                DrawResultStatCol(g, lx + 455f * _s,  my, "UNSTABLE RATE", ur.ToString("0.00", CultureInfo.InvariantCulture), Color.FromArgb(230, 232, 238, 246));

                // Performance (PP + optional FC PP ONLY if missed or SB!)
                float py = my + 122f * _s;
                _tc.Draw(g, "PERFORMANCE", FontWeight.SemiBold, 13f * _s, lx, py, -1, Color.FromArgb(135, 200, 206, 216), 60);
                string mainPp = pp.ToString(CultureInfo.InvariantCulture) + " pp";
                float ppW = _tc.Draw(g, mainPp, FontWeight.Bold, 54f * _s, lx, py + 48f * _s, -1, Color.FromArgb(255, 250, 252, 255), 150);
                if (_c.showFcPP && (nMiss > 0 || nSb > 0) && fcPp > pp)
                {
                    _tc.Draw(g, "/  " + fcPp.ToString(CultureInfo.InvariantCulture) + " pp FC", FontWeight.Medium, 26f * _s,
                        lx + ppW + 20f * _s, py + 54f * _s, -1, Color.FromArgb(165, 206, 212, 224), 100);
                }

                // Minimalist monochrome HP line chart at bottom-left
                if (_c.hitResults != null && _c.hitResults.Length > 4)
                {
                    float gx = lx, gy = _h - 154f * _s, gw = 640f * _s, gh = 78f * _s;
                    using (var gBg = DrawUtil.RoundedRect(new RectangleF(gx, gy, gw, gh), 10f * _s))
                    using (var gbBr = new SolidBrush(Color.FromArgb(72, 255, 255, 255)))
                    using (var gbFill = new SolidBrush(Color.FromArgb(95, 6, 7, 10)))
                    using (var gPen = new Pen(Color.FromArgb(30, 255, 255, 255), 1f * _s))
                    {
                        g.FillPath(gbFill, gBg);
                        g.DrawPath(gPen, gBg);

                        int cnt = Math.Min(120, _c.hitResults.Length);
                        var pts = new PointF[cnt];
                        var area = new PointF[cnt + 2];
                        for (int i = 0; i < cnt; i++)
                        {
                            int idx = (int)((long)i * (_c.hitResults.Length - 1) / Math.Max(1, cnt - 1));
                            float px = gx + 10f * _s + (gw - 20f * _s) * ((float)i / Math.Max(1, cnt - 1));
                            float hpv = (float)Math.Max(0.0, Math.Min(1.0, _c.hitResults[idx].hp));
                            float ppy = gy + gh - 10f * _s - hpv * (gh - 20f * _s);
                            pts[i] = new PointF(px, ppy);
                            area[i] = pts[i];
                        }
                        area[cnt] = new PointF(gx + gw - 10f * _s, gy + gh - 10f * _s);
                        area[cnt + 1] = new PointF(gx + 10f * _s, gy + gh - 10f * _s);

                        using (var areaBr = new LinearGradientBrush(new RectangleF(gx, gy, gw, gh),
                            Color.FromArgb(62, 240, 244, 250), Color.FromArgb(6, 240, 244, 250), LinearGradientMode.Vertical))
                            g.FillPolygon(areaBr, area);
                        using (var linePen = new Pen(Color.FromArgb(225, 244, 246, 250), 2f * _s))
                            g.DrawLines(linePen, pts);
                    }
                }

                // 3. Right Side: HUGE Grade Letter from the User's Skin (or crisp osu!-style Grade Letter!)
                float rx = _w - 360f * _s;
                float ry = _h * 0.54f;
                bool drewSkinGrade = false;
                if (!string.IsNullOrWhiteSpace(_c.rankingSpritePath) && File.Exists(_c.rankingSpritePath))
                {
                    try
                    {
                        using (var gImg = new Bitmap(_c.rankingSpritePath))
                        {
                            float maxH = 470f * _s;
                            float maxW = 420f * _s;
                            float sc = Math.Min(maxW / Math.Max(1, gImg.Width), maxH / Math.Max(1, gImg.Height));
                            float gw = gImg.Width * sc, gh = gImg.Height * sc;
                            g.DrawImage(gImg, rx - gw * 0.5f, ry - gh * 0.5f, gw, gh);
                            drewSkinGrade = true;
                        }
                    }
                    catch { }
                }

                if (!drewSkinGrade)
                {
                    // Iconic osu!-style bold Grade Letter with crisp white outline & smooth gradient (matches user's reference!)
                    using (var gp = new GraphicsPath(FillMode.Winding))
                    using (var sfC = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                    {
                        float gSz = (grade.Length > 1 ? 300f : 420f) * _s;
                        gp.AddString(grade, _tc.BoldFamily, (int)_tc.BoldStyle, gSz, new PointF(rx, ry), sfC);
                        gp.FillMode = FillMode.Winding;
                        RectangleF b = gp.GetBounds();
                        if (b.Width > 1 && b.Height > 1)
                        {
                            // Soft shadow
                            using (var shM = new Matrix())
                            {
                                shM.Translate(0, 12f * _s);
                                gp.Transform(shM);
                                using (var shPen = new Pen(Color.FromArgb(100, 0, 0, 0), 22f * _s) { LineJoin = LineJoin.Round })
                                    g.DrawPath(shPen, gp);
                                shM.Reset();
                                shM.Translate(0, -12f * _s);
                                gp.Transform(shM);
                            }
                            // Crisp white osu! outer rim
                            using (var rimPen = new Pen(Color.FromArgb(248, 250, 252, 255), 14f * _s) { LineJoin = LineJoin.Round })
                                g.DrawPath(rimPen, gp);
                            // Gradient fill
                            using (var fillBr = new LinearGradientBrush(b, DrawUtil.GradeColorTop(grade), DrawUtil.GradeColorBot(grade), LinearGradientMode.Vertical))
                                g.FillPath(fillBr, gp);
                        }
                    }
                }
            }
            return bmp;
        }

        private void DrawResultStatCol(Graphics g, float x, float topY, string lbl, string val, Color valCol)
        {
            _tc.Draw(g, lbl, FontWeight.SemiBold, 12.5f * _s, x, topY, -1, Color.FromArgb(132, 198, 204, 214), 50);
            _tc.Draw(g, val, FontWeight.Bold, 34f * _s, x, topY + 34f * _s, -1, valCol, 120);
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

            int l0 = 0, h0 = last;
            while (l0 <= h0)
            {
                int m = (l0 + h0) >> 1;
                if (evs[m].s < _keyCountStartMs) l0 = m + 1;
                else h0 = m - 1;
            }
            int firstGp = l0;
            count = Math.Max(0, last - firstGp + 1);

            if (evs[last].e >= mapMs) held = true;

            double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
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
            // Transition cleanly from Gameplay HUD -> Custom Minimalist ЧБ Results Screen!
            double hudAlpha = 1.0;
            double resAlpha = 0.0;
            if (_c.showResultsScreen && _c.mapEnd > 0)
            {
                double hudFadeStart = _c.mapEnd + 200.0;
                double hudFadeDur = 400.0;
                if (mapMs > hudFadeStart)
                {
                    double u = Math.Max(0.0, 1.0 - (mapMs - hudFadeStart) / hudFadeDur);
                    hudAlpha = u * u * (3.0 - 2.0 * u);
                }

                double resFadeStart = _c.mapEnd + 460.0;
                double resFadeDur = 460.0;
                if (mapMs > resFadeStart)
                {
                    double v = Math.Min(1.0, (mapMs - resFadeStart) / resFadeDur);
                    resAlpha = v * v * (3.0 - 2.0 * v);
                }
            }

            if (hudAlpha <= 0.004 && resAlpha >= 0.996 && _resultsBaked != null)
            {
                // Fast path: blit full-opacity baked minimalist Results Screen directly!
                CopyBitmapToStream(_resultsBaked, 1.0, outputStream);
                return;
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
                _fcRevealAlpha = (nMiss > 0 || nSb > 0) ? 1.0 : 0.0;
                _hasState = true;
            }
            else
            {
                // Silky cpol CountUp easing (~180-240ms smooth glide!)
                _dispHp    = Smooth(_dispHp, tHp, dtSec, 8.5);
                _dispScore = Smooth(_dispScore, tScore, dtSec, 7.5);
                _dispAcc   = Smooth(_dispAcc, tAcc, dtSec, 8.5);
                _dispUr    = Smooth(_dispUr, tUr, dtSec, 7.5);
                _dispPp    = Smooth(_dispPp, tPp, dtSec, 7.0);
                _dispFcPp  = Smooth(_dispFcPp, tFcPp, dtSec, 7.0);
                _fcRevealAlpha = Smooth(_fcRevealAlpha, (nMiss > 0 || nSb > 0) ? 1.0 : 0.0, dtSec, 7.5);

                // Combo punch ONLY on multiples of 100 (100x, 200x, 300x...)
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

            double mapSpan = Math.Max(1.0, _c.mapEnd - _c.mapStart);
            double progress = Math.Max(0.0, Math.Min(1.0, (mapMs - _c.mapStart) / mapSpan));

            using (var g = Graphics.FromImage(_canvas))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.Clear(Color.Transparent);

                if (hudAlpha > 0.005)
                {
                    if (_skinBorderBmp != null)
                        g.DrawImageUnscaled(_skinBorderBmp, 0, 0);

                    if (_c.showHpBar)
                        DrawCornerMonochromeHp(g, _dispHp);

                    if (_c.showTopBar || _c.showScore)
                        DrawMinimalTopBar(g, GetBpmAt(mapMs), scoreStr, accStr, grade);

                    if (_c.showStrainGraph && _strainLit != null)
                        DrawMinimalStrainGraph(g, progress);

                    if (_c.showHitCounter)
                        DrawHitCounterRow(g, n100, n50, nMiss, nSb);

                    if (_c.showRecords && _c.localRecords != null && _c.localRecords.Length > 0)
                        DrawLocalRecordsBoard(g, (int)Math.Round(_dispScore), tCombo, tAcc);

                    if (_c.showKeyOverlay)
                        DrawMinimalKeys(g, mapMs, dtSec);

                    if (_c.showCombo || _c.showHitError || _c.showUR || _c.showPP || _c.showFcPP)
                        DrawMinimalBottomBar(g, mapMs, dtSec, hitHint, comboStr, urStr, ppStr, fcStr, nMiss > 0 || nSb > 0);
                }

                // Fade gameplay layer down if transitioning
                if (hudAlpha < 0.999 && resAlpha <= 0.004)
                {
                    CopyBitmapToStream(_canvas, hudAlpha, outputStream);
                    return;
                }

                // Blend Results Screen smoothly on top during crossfade
                if (resAlpha > 0.004 && _resultsBaked != null)
                {
                    var cm = new ColorMatrix { Matrix33 = (float)resAlpha };
                    using (var ia = new ImageAttributes())
                    {
                        ia.SetColorMatrix(cm, ColorMatrixFlag.Default, ColorAdjustType.Bitmap);
                        g.DrawImage(_resultsBaked, new Rectangle(0, 0, _w, _h), 0, 0, _w, _h, GraphicsUnit.Pixel, ia);
                    }
                }
            }

            CopyBitmapToStream(_canvas, 1.0, outputStream);
        }

        private void CopyBitmapToStream(Bitmap bmp, double alphaMul, Stream outputStream)
        {
            var data = bmp.LockBits(new Rectangle(0, 0, _w, _h), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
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
                bmp.UnlockBits(data);
            }

            if (alphaMul < 0.999)
            {
                int scale = (int)Math.Round(alphaMul * 256.0);
                for (int i = 0; i < _rowBuf.Length; i++)
                {
                    int v = _rowBuf[i];
                    if (v != 0) _rowBuf[i] = (byte)((v * scale) >> 8);
                }
            }
            outputStream.Write(_rowBuf, 0, _rowBuf.Length);
        }

        // Monochrome (ЧБ) HP Bar in Top-Left Corner (cleanly aligned right above the strain graph!)
        private void DrawCornerMonochromeHp(Graphics g, double hp)
        {
            float bx = 24f * _s;
            float by = 24f * _s;
            float bw = 260f * _s;
            float bh = 6.5f * _s;
            float hpCl = (float)Math.Max(0.0, Math.Min(1.0, hp));

            using (var track = DrawUtil.Capsule(new RectangleF(bx, by, bw, bh)))
            using (var bgBr = new SolidBrush(Color.FromArgb(140, 8, 9, 12)))
            using (var rimPen = new Pen(Color.FromArgb(48, 255, 255, 255), 1f * _s))
            {
                g.FillPath(bgBr, track);
                var oldClip = g.Clip;
                g.SetClip(track, CombineMode.Intersect);

                float fw = Math.Max(bh, bw * hpCl);
                using (var fillPath = DrawUtil.Capsule(new RectangleF(bx, by, fw, bh)))
                using (var br = new LinearGradientBrush(new RectangleF(bx, by, bw, bh),
                    Color.FromArgb(190, 178, 184, 194), Color.FromArgb(250, 248, 250, 252), LinearGradientMode.Horizontal))
                {
                    g.FillPath(br, fillPath);
                }
                g.Clip = oldClip;
                g.DrawPath(rimPen, track);
            }
        }

        // 1. Minimal Ghost Top Telemetry (FIXED position — never jumps for borders! Natural kerning!)
        private void DrawMinimalTopBar(Graphics g, double bpm, string scoreStr, string accStr, string grade)
        {
            float cx = _w / 2f;
            float leftEdge = cx - 410f * _s;
            float rightEdge = cx + 410f * _s;
            float cy = 28f * _s;

            if (_c.showTopBar)
            {
                using (var sp = DrawUtil.StarPath(leftEdge + 9f * _s, cy, 8.8f * _s, 3.8f * _s))
                using (var sSh = new SolidBrush(Color.FromArgb(140, 0, 0, 0)))
                using (var sBr = new SolidBrush(Color.FromArgb(250, 248, 250, 255)))
                {
                    g.TranslateTransform(0, 1.3f * _s); g.FillPath(sSh, sp); g.TranslateTransform(0, -1.3f * _s);
                    g.FillPath(sBr, sp);
                }

                _tc.Draw(g, _c.stars.ToString("0.00", CultureInfo.InvariantCulture), FontWeight.Bold, 22f * _s,
                    leftEdge + 24f * _s, cy, -1, Color.FromArgb(252, 248, 250, 255), 155);

                _tc.Draw(g, Math.Round(bpm).ToString(CultureInfo.InvariantCulture) + " bpm", FontWeight.Medium, 19f * _s,
                    leftEdge + 100f * _s, cy, -1, Color.FromArgb(215, 232, 238, 248), 145);
            }

            if (_c.showScore)
            {
                _tc.Draw(g, grade, FontWeight.Bold, 24f * _s, rightEdge - 14f * _s, cy, 0, DrawUtil.GradeColor(grade), 155);

                float accRight = rightEdge - 44f * _s;
                float accW = _tc.Draw(g, accStr, FontWeight.Medium, 19.5f * _s, accRight, cy, 1, Color.FromArgb(234, 236, 242, 250), 145);

                float scoreRight = accRight - Math.Max(accW, 74f * _s) - 24f * _s;
                _tc.Draw(g, scoreStr, FontWeight.Bold, 23f * _s, scoreRight, cy, 1, Color.FromArgb(252, 250, 252, 255), 155);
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

            _tc.Draw(g, text, FontWeight.Medium, 13f * _s, x + 19f * _s, cy, -1, Color.FromArgb(230, 232, 238, 246), 125);
        }

        // 3. Dedicated Hit Counter Block (100 / 50 / MISS / SB)
        private void DrawHitCounterRow(Graphics g, int n100, int n50, int nMiss, int nSb)
        {
            float startX = 26f * _s;
            float baseY = (_c.showStrainGraph && _strainLit != null) ? (_strainPlotRect.Bottom + 44f * _s) : (_c.showHpBar ? 54f * _s : 28f * _s);
            float colW = 64f * _s;

            DrawStatColumn(g, startX + colW * 0f, baseY, "100",  n100,  Color.FromArgb(255, 110, 232, 136));
            DrawStatColumn(g, startX + colW * 1f, baseY, "50",   n50,   Color.FromArgb(255, 245, 196, 81));
            DrawStatColumn(g, startX + colW * 2f, baseY, "MISS", nMiss, Color.FromArgb(255, 242, 107, 100));
            DrawStatColumn(g, startX + colW * 3f, baseY, "SB",   nSb,   Color.FromArgb(255, 214, 140, 255));
        }

        private void DrawStatColumn(Graphics g, float x, float topY, string lbl, int val, Color accent)
        {
            int lblA = val > 0 ? 235 : 145;
            int valA = val > 0 ? 252 : 128;

            using (var dotBr = new SolidBrush(Color.FromArgb(lblA, accent.R, accent.G, accent.B)))
                g.FillEllipse(dotBr, x, topY + 2f * _s, 5.5f * _s, 5.5f * _s);

            _tc.Draw(g, lbl, FontWeight.SemiBold, 11.5f * _s, x + 9f * _s, topY + 4.5f * _s, -1,
                Color.FromArgb(lblA, accent.R, accent.G, accent.B), 130);

            _tc.Draw(g, val.ToString(CultureInfo.InvariantCulture), FontWeight.Bold, 20f * _s, x, topY + 24f * _s, -1,
                Color.FromArgb(valA, 248, 250, 255), 145);
        }

        // 3b. Live Minimal Monochrome Local Records Scoreboard (climbs past local PBs in real time!)
        private void DrawLocalRecordsBoard(Graphics g, int curScore, int curCombo, double curAcc)
        {
            var rows = new List<LocalRecord>(_c.localRecords.Length + 1);
            for (int i = 0; i < _c.localRecords.Length; i++)
                rows.Add(_c.localRecords[i]);
            rows.Add(new LocalRecord
            {
                player = string.IsNullOrEmpty(_c.playerName) ? "You" : _c.playerName,
                score = curScore,
                maxCombo = curCombo,
                acc = curAcc,
                isCurrent = true
            });
            rows.Sort((a, b) => b.score.CompareTo(a.score));

            float x = 24f * _s;
            float y = 264f * _s;
            float w = 232f * _s;
            float rowH = 38f * _s;
            float gap = 5f * _s;

            int maxRows = Math.Min(5, rows.Count);
            for (int i = 0; i < maxRows; i++)
            {
                var r = rows[i];
                float ry = y + i * (rowH + gap);
                using (var card = DrawUtil.RoundedRect(new RectangleF(x, ry, w, rowH), 7f * _s))
                using (var bg = new SolidBrush(r.isCurrent ? Color.FromArgb(145, 34, 38, 46) : Color.FromArgb(88, 12, 13, 16)))
                using (var pen = new Pen(r.isCurrent ? Color.FromArgb(200, 255, 255, 255) : Color.FromArgb(36, 255, 255, 255), (r.isCurrent ? 1.4f : 1f) * _s))
                {
                    g.FillPath(bg, card);
                    g.DrawPath(pen, card);
                }
                if (r.isCurrent)
                {
                    using (var bar = DrawUtil.Capsule(new RectangleF(x + 3f * _s, ry + 7f * _s, 3f * _s, rowH - 14f * _s)))
                    using (var barBr = new SolidBrush(Color.FromArgb(250, 255, 255, 255)))
                        g.FillPath(barBr, bar);
                }

                Color mainCol = r.isCurrent ? Color.FromArgb(255, 255, 255, 255) : Color.FromArgb(228, 234, 240, 248);
                Color subCol  = r.isCurrent ? Color.FromArgb(225, 224, 230, 240) : Color.FromArgb(156, 196, 202, 212);
                int sh = 115;

                _tc.Draw(g, "#" + (i + 1), FontWeight.Bold, 13f * _s, x + 12f * _s, ry + rowH * 0.5f, -1, mainCol, sh);
                string nm = r.player ?? "Player";
                if (nm.Length > 12) nm = nm.Substring(0, 11) + "…";
                _tc.Draw(g, nm, FontWeight.SemiBold, 13f * _s, x + 36f * _s, ry + 12f * _s, -1, mainCol, sh);
                _tc.Draw(g, DrawUtil.FormatScore(r.score), FontWeight.Medium, 12f * _s, x + 36f * _s, ry + 27f * _s, -1, subCol, sh);
                _tc.Draw(g, r.maxCombo + "x", FontWeight.SemiBold, 12f * _s, x + w - 10f * _s, ry + 27f * _s, 1, subCol, sh);
            }
        }

        // 4. Snappy Exact-Sync Right Key Visualizer + Live BPM
        private void DrawMinimalKeys(Graphics g, double mapMs, double dtSec)
        {
            float laneW = 248f * _s;
            float laneH = 38f * _s;
            float gap = 10f * _s;
            float rightEdge = _w - 78f * _s;
            float laneX = rightEdge - laneW;
            float topY = _h * 0.45f;

            DrawKeyLane(g, _c.k1Events, mapMs, dtSec, ref _dispBpm1, laneX, topY, laneW, laneH, "k1");
            DrawKeyLane(g, _c.k2Events, mapMs, dtSec, ref _dispBpm2, laneX, topY + laneH + gap, laneW, laneH, "k2");
        }

        private void DrawKeyLane(Graphics g, KeyEvent[] evs, double mapMs, double dtSec, ref double dispBpm, float x, float y, float w, float h, string label)
        {
            int count;
            bool held;
            double rawBpm = ComputeKeyBpm(evs, mapMs, out count, out held);
            dispBpm = rawBpm >= 25 ? Smooth(dispBpm < 25 ? rawBpm : dispBpm, rawBpm, dtSec, 9.5) : Smooth(dispBpm, 0, dtSec, 8.5);

            string cntStr = count.ToString(CultureInfo.InvariantCulture);
            double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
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
                _tc.Draw(g, bpmText, FontWeight.Bold, 16.5f * _s, x + w - 8f * _s, y + h * 0.5f, 1, Color.FromArgb(a, 255, 255, 255), 160);
            }

            float txtX = barX + barW + 10f * _s;
            _tc.Draw(g, cntStr, FontWeight.SemiBold, 15.5f * _s, txtX, y + 11.5f * _s, -1, Color.FromArgb(250, 246, 248, 252), 130);
            _tc.Draw(g, label, FontWeight.Regular, 13.5f * _s, txtX, y + 28f * _s, -1, Color.FromArgb(205, 200, 208, 220), 110);
        }

        // 5. Minimal Ghost Bottom Bar (FIXED position, natural kerning, FC PP shown ONLY after a miss or SB!)
        private void DrawMinimalBottomBar(
            Graphics g, double mapMs, double dtSec, int hitIdx,
            string comboStr, string urStr, string ppStr, string fcStr, bool hasChoke)
        {
            float cx = _w / 2f;
            float baseY = _h - 36f * _s;

            if (_c.showCombo)
            {
                float punchScale = 1f + (float)(_comboPunch * 0.14);
                float comboSize = 30f * _s * punchScale;
                _tc.Draw(g, comboStr, FontWeight.Bold, comboSize, cx - 188f * _s, baseY, 1, Color.FromArgb(252, 250, 252, 255), 165);
            }

            if (_c.showPP || _c.showFcPP)
            {
                float px = cx + 188f * _s;
                bool showFcNow = _c.showFcPP && _fcRevealAlpha > 0.02;
                if (_c.showPP && showFcNow)
                {
                    float ppW = _tc.Draw(g, ppStr, FontWeight.Bold, 28f * _s, px, baseY, -1, Color.FromArgb(252, 250, 252, 255), 165);
                    int fcA = (int)(196 * _fcRevealAlpha);
                    _tc.Draw(g, fcStr, FontWeight.Medium, 18.5f * _s, px + ppW + 9f * _s, baseY + 3f * _s, -1, Color.FromArgb(fcA, 212, 220, 234), 145);
                }
                else if (_c.showPP)
                {
                    _tc.Draw(g, ppStr + "pp", FontWeight.Bold, 28f * _s, px, baseY, -1, Color.FromArgb(252, 250, 252, 255), 165);
                }
                else if (showFcNow)
                {
                    int fcA = (int)(252 * _fcRevealAlpha);
                    _tc.Draw(g, fcStr.TrimStart('/', ' '), FontWeight.Bold, 26f * _s, px, baseY, -1, Color.FromArgb(fcA, 250, 252, 255), 165);
                }
            }

            if (_c.showUR)
            {
                float urTop = _h - 72f * _s;
                _tc.Draw(g, "UR", FontWeight.SemiBold, 11.5f * _s, cx, urTop + 5f * _s, 0, Color.FromArgb(200, 208, 218, 232), 140);
                _tc.Draw(g, urStr, FontWeight.Bold, 19.5f * _s, cx, urTop + 23f * _s, 0, Color.FromArgb(252, 250, 252, 255), 150);
            }

            if (_c.showHitError)
            {
                float barW = 300f * _s;
                float barH = 5.5f * _s;
                float bx = cx - barW / 2f;
                float by = _h - 34f * _s;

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
            if (_resultsBaked != null) _resultsBaked.Dispose();
            _tc.Dispose();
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
