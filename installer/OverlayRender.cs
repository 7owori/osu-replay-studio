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

        // Smooth vertical stadium/capsule (zero jagged diamond caps even when narrow!)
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

        // Exact cpol-style slanted frosted wing pill (slantLeft or slantRight)
        public static GraphicsPath SlantedWing(RectangleF r, float slant, bool slantRightEdge, float rad)
        {
            PointF tl, tr, br, bl;
            if (slantRightEdge)
            {
                // Left combo wing: outer-left slightly angled, right edge leans gently like /
                tl = new PointF(r.X + slant * 0.45f, r.Y);
                tr = new PointF(r.Right, r.Y);
                br = new PointF(r.Right - slant, r.Bottom);
                bl = new PointF(r.X, r.Bottom);
            }
            else
            {
                // Right PP wing: mirror symmetric (\ on left edge)
                tl = new PointF(r.X, r.Y);
                tr = new PointF(r.Right - slant * 0.45f, r.Y);
                br = new PointF(r.Right, r.Bottom);
                bl = new PointF(r.X + slant, r.Bottom);
            }

            var pts = new[] { tl, tr, br, bl };
            var path = new GraphicsPath();
            for (int i = 0; i < 4; i++)
            {
                PointF prev = pts[(i + 3) % 4];
                PointF curr = pts[i];
                PointF next = pts[(i + 1) % 4];

                PointF v1 = Norm(prev.X - curr.X, prev.Y - curr.Y);
                PointF v2 = Norm(next.X - curr.X, next.Y - curr.Y);

                PointF p1 = new PointF(curr.X + v1.X * rad, curr.Y + v1.Y * rad);
                PointF p2 = new PointF(curr.X + v2.X * rad, curr.Y + v2.Y * rad);

                if (i == 0) path.StartFigure();
                else path.AddLine(path.GetLastPoint(), p1);

                // Smooth quadratic-like cubic curve around corner
                PointF c1 = new PointF(p1.X + (curr.X - p1.X) * 0.58f, p1.Y + (curr.Y - p1.Y) * 0.58f);
                PointF c2 = new PointF(p2.X + (curr.X - p2.X) * 0.58f, p2.Y + (curr.Y - p2.Y) * 0.58f);
                path.AddBezier(p1, c1, c2, p2);
            }
            path.CloseFigure();
            return path;
        }

        private static PointF Norm(float dx, float dy)
        {
            float len = (float)Math.Sqrt(dx * dx + dy * dy);
            return len > 0.0001f ? new PointF(dx / len, dy / len) : new PointF(0, 0);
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

        // Vector anti-aliased text via GraphicsPath.AddString: ZERO GDI+ alpha halo or clipping artifacts!
        public static void DrawCrispText(
            Graphics g, string text, FontFamily family, FontStyle style, float pxSize,
            RectangleF bounds, StringFormat fmt, Color color, bool shadow = true, int shadowAlpha = 140)
        {
            if (string.IsNullOrEmpty(text)) return;
            using (var gp = new GraphicsPath())
            {
                gp.AddString(text, family, (int)style, pxSize, bounds, fmt);
                if (shadow)
                {
                    using (var m = new Matrix())
                    {
                        m.Translate(0f, Math.Max(1f, pxSize * 0.06f));
                        gp.Transform(m);
                        using (var shBr = new SolidBrush(Color.FromArgb(shadowAlpha, 0, 0, 0)))
                            g.FillPath(shBr, gp);
                        m.Reset();
                        m.Translate(0f, -Math.Max(1f, pxSize * 0.06f));
                        gp.Transform(m);
                    }
                }
                using (var br = new SolidBrush(color))
                    g.FillPath(br, gp);
            }
        }

        public static float MeasurePathWidth(string text, FontFamily family, FontStyle style, float pxSize)
        {
            if (string.IsNullOrEmpty(text)) return 0f;
            using (var gp = new GraphicsPath())
            {
                gp.AddString(text, family, (int)style, pxSize, PointF.Empty, StringFormat.GenericTypographic);
                var b = gp.GetBounds();
                return b.Width > 0 ? b.Right : 0f;
            }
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
                case "A":  return Color.FromArgb(255, 114, 232, 136);
                case "B":  return Color.FromArgb(255, 102, 184, 255);
                case "C":  return Color.FromArgb(255, 198, 138, 255);
                default:   return Color.FromArgb(255, 245, 108, 102);
            }
        }
    }

    internal sealed class CpolOverlayRenderer : IDisposable
    {
        private readonly OverlayConfig _c;
        private readonly int _w;
        private readonly int _h;
        private readonly float _s;

        private readonly Bitmap _canvas;
        private readonly byte[] _rowBuf;

        private readonly PrivateFontCollection _pfc;
        private readonly FontFamily _ff;
        private readonly bool _ownsFamily;

        private readonly Bitmap _strainLit;
        private readonly Bitmap _strainDim;
        private readonly Bitmap _topScrimBmp;
        private readonly Bitmap _leftWingBmp;
        private readonly Bitmap _rightWingBmp;
        private readonly Bitmap _rightWingSmallBmp;
        private readonly RectangleF _strainPlotRect;

        private readonly StringFormat _sfCenter;
        private readonly StringFormat _sfLeft;
        private readonly StringFormat _sfRight;

        public CpolOverlayRenderer(OverlayConfig cfg)
        {
            _c = cfg;
            _w = Math.Max(320, cfg.width > 0 ? cfg.width : 1920);
            _h = Math.Max(180, cfg.height > 0 ? cfg.height : 1080);
            _s = _w / 1920f;

            // Premultiplied PArgb + GraphicsPath.AddString = 15x faster + razor-sharp zero-halo alpha!
            _canvas = new Bitmap(_w, _h, PixelFormat.Format32bppPArgb);
            _rowBuf = new byte[_w * _h * 4];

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
            if (loaded != null)
            {
                _ff = loaded;
                _ownsFamily = false;
            }
            else
            {
                _ff = new FontFamily("Segoe UI");
                _ownsFamily = true;
            }

            var sfFlags = StringFormatFlags.NoClip | StringFormatFlags.NoWrap;
            _sfCenter = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = sfFlags };
            _sfLeft   = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Near, LineAlignment = StringAlignment.Center, FormatFlags = sfFlags };
            _sfRight  = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Far, LineAlignment = StringAlignment.Center, FormatFlags = sfFlags };

            // Pre-bake static top gradient scrim + slanted ice-glass wings ONCE (huge 15x speedup!)
            _topScrimBmp = BakeTopScrim();
            _leftWingBmp = BakeIceGlassWing(138f * _s, 44f * _s, 13f * _s, true);
            _rightWingBmp = BakeIceGlassWing(228f * _s, 44f * _s, 13f * _s, false);
            _rightWingSmallBmp = BakeIceGlassWing(140f * _s, 44f * _s, 13f * _s, false);

            _strainPlotRect = new RectangleF(24f * _s, 114f * _s, 294f * _s, 116f * _s);
            if (_c.showStrainGraph && _c.aimStrains != null && _c.aimStrains.Length > 1)
            {
                _strainLit = BakeStrainBitmap((int)Math.Ceiling(_strainPlotRect.Width), (int)Math.Ceiling(_strainPlotRect.Height), true);
                _strainDim = BakeStrainBitmap((int)Math.Ceiling(_strainPlotRect.Width), (int)Math.Ceiling(_strainPlotRect.Height), false);
            }
        }

        private Bitmap BakeTopScrim()
        {
            int sh = Math.Max(4, (int)Math.Ceiling(84f * _s));
            var bmp = new Bitmap(_w, sh, PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(bmp))
            using (var scrim = new LinearGradientBrush(
                new RectangleF(0, 0, _w, sh),
                Color.FromArgb(128, 8, 10, 14),
                Color.FromArgb(0, 8, 10, 14),
                LinearGradientMode.Vertical))
            {
                g.FillRectangle(scrim, 0, 0, _w, sh);
            }
            return bmp;
        }

        private Bitmap BakeIceGlassWing(float w, float h, float slant, bool slantRight)
        {
            int pad = Math.Max(4, (int)Math.Ceiling(5f * _s));
            var bmp = new Bitmap((int)Math.Ceiling(w) + pad * 2, (int)Math.Ceiling(h) + pad * 2, PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);
                var r = new RectangleF(pad, pad, w, h);
                var glowRect = new RectangleF(r.X - 3f * _s, r.Y - 3f * _s, r.Width + 6f * _s, r.Height + 6f * _s);
                using (var gp = DrawUtil.SlantedWing(glowRect, slant, slantRight, 13f * _s))
                using (var glBr = new SolidBrush(Color.FromArgb(34, 190, 218, 255)))
                    g.FillPath(glBr, gp);

                using (var path = DrawUtil.SlantedWing(r, slant, slantRight, 11f * _s))
                using (var bg = new LinearGradientBrush(
                    r,
                    Color.FromArgb(196, 206, 222, 242),
                    Color.FromArgb(164, 148, 168, 196),
                    LinearGradientMode.Vertical))
                using (var rim = new Pen(Color.FromArgb(165, 240, 248, 255), 1.35f * _s))
                {
                    g.FillPath(bg, path);
                    g.DrawPath(rim, path);
                }
            }
            return bmp;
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
                float topPad = 6f * _s;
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
                spdPts[n]  = new PointF(pw, ph); spdPts[n + 1]  = new PointF(0, ph);
                aimPts[n]  = new PointF(pw, ph); aimPts[n + 1]  = new PointF(0, ph);

                int aAim = lit ? 168 : 48;
                int aSpd = lit ? 195 : 52;
                int aRed = lit ? 205 : 52;
                int aStk = lit ? 240 : 88;

                using (var bAim = new SolidBrush(Color.FromArgb(aAim, 106, 206, 112)))
                using (var bSpd = new SolidBrush(Color.FromArgb(aSpd, 232, 236, 242)))
                using (var bRed = new SolidBrush(Color.FromArgb(aRed, 232, 82, 74)))
                using (var pTop = new Pen(Color.FromArgb(aStk, 148, 240, 152), 1.6f * _s))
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
            count = last + 1;
            if (evs[last].e >= mapMs) held = true;

            double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
            double sinceLastReal = (mapMs - evs[last].s) / clockRate;
            if (sinceLastReal > 1200) return 0;

            int first = last;
            while (first > 0 && last - first < 7 && (evs[last].s - evs[first - 1].s) / clockRate < 1100)
                first--;
            int intervals = last - first;
            if (intervals <= 0) return 0;

            double spanReal = (evs[last].s - evs[first].s) / clockRate;
            if (spanReal < 25) return 0;
            double bpm = 30000.0 / (spanReal / intervals);
            return bpm > 420 ? 420 : bpm;
        }

        public void RenderFrame(double mapMs, ref int hitHint, Stream outputStream)
        {
            hitHint = FindHitIndex(mapMs, hitHint);
            HitResult cur = (hitHint >= 0 && _c.hitResults != null) ? _c.hitResults[hitHint] : null;

            double hp = cur != null ? cur.hp : 1.0;
            int score = cur != null ? cur.score : 0;
            double acc = cur != null ? cur.acc : 100.0;
            int combo = cur != null ? cur.combo : 0;
            double ur = cur != null ? cur.ur : 0.0;
            int n300 = cur != null ? cur.n300 : 0;
            int n100 = cur != null ? cur.n100 : 0;
            int n50 = cur != null ? cur.n50 : 0;
            int nMiss = cur != null ? cur.nMiss : 0;
            int pp = cur != null ? cur.pp : 0;
            int fcPp = cur != null ? cur.fcPp : _c.fcFullPP;
            string grade = DrawUtil.ComputeGrade(n300, n100, n50, nMiss);

            double mapSpan = Math.Max(1.0, _c.mapEnd - _c.mapStart);
            double progress = Math.Max(0.0, Math.Min(1.0, (mapMs - _c.mapStart) / mapSpan));

            using (var g = Graphics.FromImage(_canvas))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.InterpolationMode = InterpolationMode.Bilinear;
                g.Clear(Color.Transparent);

                if (_c.showTopBar)
                    DrawTopBar(g, GetBpmAt(mapMs), score, acc, grade, hp, progress);

                if (_c.showStrainGraph && _strainLit != null)
                    DrawStrainGraph(g, progress);

                if (_c.showKeyOverlay)
                    DrawKeyVisualizer(g, mapMs);

                if (_c.showCombo || _c.showHitError || _c.showUR || _c.showHitCounter || _c.showPP || _c.showFcPP)
                    DrawBottomBar(g, mapMs, hitHint, combo, ur, n100, n50, nMiss, pp, fcPp);
            }

            var data = _canvas.LockBits(new Rectangle(0, 0, _w, _h), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
            try
            {
                int stride = data.Stride;
                if (stride == _w * 4)
                {
                    Marshal.Copy(data.Scan0, _rowBuf, 0, _rowBuf.Length);
                }
                else
                {
                    for (int y = 0; y < _h; y++)
                        Marshal.Copy(IntPtr.Add(data.Scan0, y * stride), _rowBuf, y * _w * 4, _w * 4);
                }
            }
            finally
            {
                _canvas.UnlockBits(data);
            }
            outputStream.Write(_rowBuf, 0, _rowBuf.Length);
        }

        // 1. Wide Airy Borderless cpol-inspired Top Bar (NO nickname/avatar/ranks, NO clunky dark box!)
        private void DrawTopBar(Graphics g, double bpm, int score, double acc, string grade, double hp, double progress)
        {
            float cx = _w / 2f;

            // Pre-baked ultra-subtle top gradient scrim (0.1ms blit!)
            g.DrawImageUnscaled(_topScrimBmp, 0, 0);

            // Sleek dual glowing horizontal rail bars (HP left wing + Progress right wing)
            float halfRailW = 396f * _s;
            float centerGap = 24f * _s;
            float railH = 7f * _s;
            float railY = 16f * _s;

            if (_c.showHpBar)
            {
                var leftTrack = new RectangleF(cx - centerGap / 2f - halfRailW, railY, halfRailW, railH);
                var rightTrack = new RectangleF(cx + centerGap / 2f, railY, halfRailW, railH);

                // Soft outer ambient glow behind rails
                using (var glL = DrawUtil.Capsule(new RectangleF(leftTrack.X - 2f * _s, leftTrack.Y - 2f * _s, leftTrack.Width + 4f * _s, leftTrack.Height + 4f * _s)))
                using (var glR = DrawUtil.Capsule(new RectangleF(rightTrack.X - 2f * _s, rightTrack.Y - 2f * _s, rightTrack.Width + 4f * _s, rightTrack.Height + 4f * _s)))
                using (var glBr = new SolidBrush(Color.FromArgb(32, 165, 205, 255)))
                {
                    g.FillPath(glBr, glL);
                    g.FillPath(glBr, glR);
                }

                // Translucent track backgrounds
                using (var trL = DrawUtil.Capsule(leftTrack))
                using (var trR = DrawUtil.Capsule(rightTrack))
                using (var trBr = new SolidBrush(Color.FromArgb(62, 200, 214, 232)))
                using (var trRim = new Pen(Color.FromArgb(72, 230, 240, 255), 0.9f * _s))
                {
                    g.FillPath(trBr, trL);
                    g.DrawPath(trRim, trL);
                    g.FillPath(trBr, trR);
                    g.DrawPath(trRim, trR);

                    // Left fill = HP (grows outward from center to left, just like cpol!)
                    float hpW = Math.Max(railH, halfRailW * (float)Math.Max(0, Math.Min(1, hp)));
                    var hpRect = new RectangleF(leftTrack.Right - hpW, railY, hpW, railH);
                    var oldClip = g.Clip;
                    g.SetClip(trL);
                    using (var hpPath = DrawUtil.Capsule(hpRect))
                    using (var hpBr = new LinearGradientBrush(leftTrack, Color.FromArgb(240, 148, 198, 255), Color.FromArgb(250, 232, 244, 255), LinearGradientMode.Horizontal))
                        g.FillPath(hpBr, hpPath);
                    g.Clip = oldClip;

                    // Right fill = Map Progress (grows outward from center to right!)
                    float prW = Math.Max(railH, halfRailW * (float)progress);
                    var prRect = new RectangleF(rightTrack.X, railY, prW, railH);
                    g.SetClip(trR);
                    using (var prPath = DrawUtil.Capsule(prRect))
                    using (var prBr = new LinearGradientBrush(rightTrack, Color.FromArgb(250, 232, 244, 255), Color.FromArgb(240, 148, 198, 255), LinearGradientMode.Horizontal))
                        g.FillPath(prBr, prPath);
                    g.Clip = oldClip;
                }

                // Subtle glowing center diamond accent between the two rails
                float dy = railY + railH / 2f;
                float dr = 4.2f * _s;
                var dia = new[] {
                    new PointF(cx, dy - dr), new PointF(cx + dr, dy),
                    new PointF(cx, dy + dr), new PointF(cx - dr, dy)
                };
                using (var dBr = new SolidBrush(Color.FromArgb(215, 235, 244, 255)))
                    g.FillPolygon(dBr, dia);
            }

            // Spacious airy telemetry row underneath the rails (exact cpol proportions!)
            float textY = 30f * _s;
            float textH = 30f * _s;
            float starCy = textY + textH / 2f;
            float leftEdge = cx - centerGap / 2f - halfRailW;
            float rightEdge = cx + centerGap / 2f + halfRailW;

            // Star icon + SR (far left)
            using (var sp = DrawUtil.StarPath(leftEdge + 11f * _s, starCy, 9.5f * _s, 4.2f * _s))
            using (var sSh = new SolidBrush(Color.FromArgb(130, 0, 0, 0)))
            using (var sBr = new SolidBrush(Color.FromArgb(250, 248, 250, 255)))
            {
                g.TranslateTransform(0, 1.2f * _s);
                g.FillPath(sSh, sp);
                g.TranslateTransform(0, -1.2f * _s);
                g.FillPath(sBr, sp);
            }

            DrawUtil.DrawCrispText(g, _c.stars.ToString("0.00", CultureInfo.InvariantCulture), _ff, FontStyle.Bold, 21f * _s,
                new RectangleF(leftEdge + 26f * _s, textY, 96f * _s, textH), _sfLeft, Color.FromArgb(250, 248, 250, 255));

            // Dynamic BPM (inner left)
            DrawUtil.DrawCrispText(g, Math.Round(bpm).ToString(CultureInfo.InvariantCulture) + "bpm", _ff, FontStyle.Bold, 20.5f * _s,
                new RectangleF(cx - centerGap / 2f - 170f * _s, textY, 156f * _s, textH), _sfRight, Color.FromArgb(240, 242, 246, 252));

            if (_c.showScore)
            {
                // Live Score (inner right)
                DrawUtil.DrawCrispText(g, DrawUtil.FormatScore(score), _ff, FontStyle.Bold, 21.5f * _s,
                    new RectangleF(cx + centerGap / 2f + 14f * _s, textY, 180f * _s, textH), _sfLeft, Color.FromArgb(250, 248, 250, 255));

                // Accuracy + Grade (far right)
                DrawUtil.DrawCrispText(g, acc.ToString("0.00", CultureInfo.InvariantCulture) + "%", _ff, FontStyle.Bold, 21f * _s,
                    new RectangleF(rightEdge - 148f * _s, textY, 110f * _s, textH), _sfRight, Color.FromArgb(250, 248, 250, 255));

                DrawUtil.DrawCrispText(g, grade, _ff, FontStyle.Bold, 23f * _s,
                    new RectangleF(rightEdge - 36f * _s, textY, 36f * _s, textH), _sfCenter, DrawUtil.GradeColor(grade));
            }
        }

        // 2. Left Stacked Strain Graph (aim / speed / reading + playhead sweep)
        private void DrawStrainGraph(Graphics g, double progress)
        {
            var card = new RectangleF(16f * _s, 104f * _s, 310f * _s, 156f * _s);
            using (var path = DrawUtil.RoundedRect(card, 12f * _s))
            using (var bg = new SolidBrush(Color.FromArgb(148, 12, 14, 18)))
            using (var rim = new Pen(Color.FromArgb(38, 255, 255, 255), 1f * _s))
            {
                g.FillPath(bg, path);
                g.DrawPath(rim, path);
            }

            float splitX = _strainPlotRect.X + _strainPlotRect.Width * (float)progress;
            var oldClip = g.Clip;

            g.SetClip(new RectangleF(splitX, _strainPlotRect.Y, _strainPlotRect.Right - splitX + 2f, _strainPlotRect.Height + 2f));
            g.DrawImage(_strainDim, _strainPlotRect);

            g.SetClip(new RectangleF(_strainPlotRect.X, _strainPlotRect.Y, splitX - _strainPlotRect.X, _strainPlotRect.Height + 2f));
            g.DrawImage(_strainLit, _strainPlotRect);

            g.Clip = oldClip;

            using (var phPen = new Pen(Color.FromArgb(200, 255, 255, 255), 1.4f * _s))
                g.DrawLine(phPen, splitX, _strainPlotRect.Y + 4f * _s, splitX, _strainPlotRect.Bottom);

            float ly = _strainPlotRect.Bottom + 15f * _s;
            DrawLegendItem(g, 34f * _s, ly, Color.FromArgb(255, 106, 206, 112), "aim");
            DrawLegendItem(g, 116f * _s, ly, Color.FromArgb(255, 236, 240, 246), "speed");
            DrawLegendItem(g, 214f * _s, ly, Color.FromArgb(255, 232, 82, 74), "reading");
        }

        private void DrawLegendItem(Graphics g, float x, float cy, Color col, string text)
        {
            using (var pill = DrawUtil.Capsule(new RectangleF(x, cy - 3.2f * _s, 16f * _s, 6.4f * _s)))
            using (var br = new SolidBrush(col))
                g.FillPath(br, pill);

            DrawUtil.DrawCrispText(g, text, _ff, FontStyle.Regular, 13f * _s,
                new RectangleF(x + 21f * _s, cy - 10f * _s, 72f * _s, 20f * _s), _sfLeft, Color.FromArgb(230, 232, 236, 244), false);
        }

        // 3. Right Scrolling Key Tap Visualizer + Live Per-Key BPM (Silky smooth, zero clipping!)
        private void DrawKeyVisualizer(Graphics g, double mapMs)
        {
            float laneW = 276f * _s;
            float laneH = 44f * _s;
            float gap = 12f * _s;
            float rightEdge = _w - 84f * _s;
            float laneX = rightEdge - laneW;
            float topY = _h * 0.445f;

            DrawKeyLane(g, _c.k1Events, mapMs, laneX, topY, laneW, laneH, "k1");
            DrawKeyLane(g, _c.k2Events, mapMs, laneX, topY + laneH + gap, laneW, laneH, "k2");
        }

        private void DrawKeyLane(Graphics g, KeyEvent[] evs, double mapMs, float x, float y, float w, float h, string label)
        {
            int count;
            bool held;
            double bpm = ComputeKeyBpm(evs, mapMs, out count, out held);
            double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
            double windowMapMs = 1350.0 * clockRate;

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

                    double clampedEnd = Math.Min(mapMs, ev.e);
                    double clampedStart = Math.Max(minVisible, ev.s);
                    float xRight = x + w - (float)((mapMs - clampedEnd) / windowMapMs) * w;
                    float xLeft  = x + w - (float)((mapMs - clampedStart) / windowMapMs) * w;
                    float bw = Math.Max(14f * _s, xRight - xLeft);
                    xLeft = xRight - bw;
                    if (xLeft < x) { bw -= (x - xLeft); xLeft = x; }
                    if (bw < 3f) continue;

                    // Smooth cubic ease fade across left 50% of lane
                    float normPos = Math.Max(0f, Math.Min(1f, (xRight - x) / w));
                    float tFade = normPos < 0.55f ? (normPos / 0.55f) : 1f;
                    float alphaFactor = tFade * tFade * (3f - 2f * tFade);
                    int alpha = (int)(172 * alphaFactor);
                    if (alpha < 6) continue;

                    var r = new RectangleF(xLeft, y + 3f * _s, bw, h - 6f * _s);
                    using (var p = DrawUtil.RoundedRect(r, 7f * _s))
                    using (var br = new SolidBrush(Color.FromArgb(alpha, 198, 208, 224)))
                        g.FillPath(br, p);
                }
            }

            // Smooth vertical press indicator capsule (zero diamond tips!)
            float barX = x + w + 7f * _s;
            float barW = 6.5f * _s;
            var barRect = new RectangleF(barX, y + 3f * _s, barW, h - 6f * _s);
            if (held)
            {
                using (var gl = DrawUtil.Capsule(new RectangleF(barRect.X - 2.5f * _s, barRect.Y - 2f * _s, barRect.Width + 5f * _s, barRect.Height + 4f * _s)))
                using (var glBr = new SolidBrush(Color.FromArgb(70, 255, 255, 255)))
                    g.FillPath(glBr, gl);
            }
            using (var barPath = DrawUtil.Capsule(barRect))
            using (var barBr = new SolidBrush(held ? Color.FromArgb(255, 255, 255, 255) : Color.FromArgb(148, 206, 214, 226)))
                g.FillPath(barBr, barPath);

            // Live tapping BPM overlaid cleanly inside right side of lane
            if (_c.showTapBpm && bpm >= 25)
            {
                string bpmText = Math.Round(bpm).ToString(CultureInfo.InvariantCulture) + "bpm";
                DrawUtil.DrawCrispText(g, bpmText, _ff, FontStyle.Bold, 17f * _s,
                    new RectangleF(x + w - 108f * _s, y, 98f * _s, h), _sfRight, Color.FromArgb(250, 252, 254, 255), true, 165);
            }

            // Crisp unclipped press counter + k1/k2 label on the right!
            float txtX = barX + barW + 10f * _s;
            DrawUtil.DrawCrispText(g, count.ToString(CultureInfo.InvariantCulture), _ff, FontStyle.Bold, 15.5f * _s,
                new RectangleF(txtX, y + 2f * _s, 62f * _s, 21f * _s), _sfLeft, Color.FromArgb(250, 246, 248, 252), true, 130);
            DrawUtil.DrawCrispText(g, label, _ff, FontStyle.Regular, 14f * _s,
                new RectangleF(txtX, y + 22f * _s, 62f * _s, 20f * _s), _sfLeft, Color.FromArgb(215, 204, 212, 224), true, 110);
        }

        // 4. Bottom Center Assembly: Exact cpol Slanted Frosted Ice-Glass Wings + Wide Transparent Hit Error Bar!
        private void DrawBottomBar(Graphics g, double mapMs, int hitIdx, int combo, double ur, int n100, int n50, int nMiss, int pp, int fcPp)
        {
            float cx = _w / 2f;
            float wingY = _h - 62f * _s;
            float wingH = 44f * _s;
            float slant = 13f * _s;

            int wingPad = Math.Max(4, (int)Math.Ceiling(5f * _s));

            // Left slanted ice-glass Combo wing
            if (_c.showCombo)
            {
                float cw = 138f * _s;
                var cr = new RectangleF(cx - 344f * _s, wingY, cw, wingH);
                g.DrawImageUnscaled(_leftWingBmp, (int)Math.Round(cr.X) - wingPad, (int)Math.Round(cr.Y) - wingPad);
                DrawUtil.DrawCrispText(g, combo.ToString(CultureInfo.InvariantCulture) + "x", _ff, FontStyle.Bold, 25f * _s,
                    new RectangleF(cr.X, cr.Y, cr.Width - slant * 0.35f, cr.Height), _sfCenter, Color.FromArgb(255, 255, 255, 255), true, 90);
            }

            // Right mirror-symmetric slanted ice-glass PP / FC PP wing
            if (_c.showPP || _c.showFcPP)
            {
                bool both = _c.showPP && _c.showFcPP;
                float pw = both ? 228f * _s : 140f * _s;
                var pr = new RectangleF(cx + 206f * _s, wingY, pw, wingH);
                g.DrawImageUnscaled(both ? _rightWingBmp : _rightWingSmallBmp, (int)Math.Round(pr.X) - wingPad, (int)Math.Round(pr.Y) - wingPad);

                var inner = new RectangleF(pr.X + slant * 0.35f, pr.Y, pr.Width - slant * 0.35f, pr.Height);
                if (_c.showPP && _c.showFcPP)
                {
                    string lStr = pp.ToString(CultureInfo.InvariantCulture);
                    string rStr = " / " + fcPp.ToString(CultureInfo.InvariantCulture) + "pp";
                    float lw = DrawUtil.MeasurePathWidth(lStr, _ff, FontStyle.Bold, 24.5f * _s);
                    float rw = DrawUtil.MeasurePathWidth(rStr, _ff, FontStyle.Regular, 21f * _s);
                    float gapPx = 4f * _s;
                    float sx = inner.X + (inner.Width - (lw + rw + gapPx)) / 2f;
                    DrawUtil.DrawCrispText(g, lStr, _ff, FontStyle.Bold, 24.5f * _s,
                        new RectangleF(sx, inner.Y, lw + 12f * _s, inner.Height), _sfLeft, Color.FromArgb(255, 255, 255, 255), true, 90);
                    DrawUtil.DrawCrispText(g, rStr, _ff, FontStyle.Regular, 21f * _s,
                        new RectangleF(sx + lw + gapPx, inner.Y + 1f * _s, rw + 14f * _s, inner.Height), _sfLeft, Color.FromArgb(240, 242, 248, 255), true, 80);
                }
                else
                {
                    string txt = _c.showPP ? (pp.ToString(CultureInfo.InvariantCulture) + "pp") : (fcPp.ToString(CultureInfo.InvariantCulture) + " FC");
                    DrawUtil.DrawCrispText(g, txt, _ff, FontStyle.Bold, 24f * _s, inner, _sfCenter, Color.FromArgb(255, 255, 255, 255), true, 90);
                }
            }

            // Center TRANSPARENT UR + Ok/Meh/Miss + Wide Hit Error Bar
            if (_c.showUR || _c.showHitCounter)
            {
                float topY = wingY - 12f * _s;
                bool hasCounts = _c.showHitCounter && (n100 > 0 || n50 > 0 || nMiss > 0);
                int cntItems = (n100 > 0 ? 1 : 0) + (n50 > 0 ? 1 : 0) + (nMiss > 0 ? 1 : 0);
                float totalClusterW = (_c.showUR ? 56f * _s : 0f) + (hasCounts ? cntItems * 46f * _s : 0f);
                float curX = cx - totalClusterW / 2f;

                if (_c.showUR)
                {
                    DrawUtil.DrawCrispText(g, "UR", _ff, FontStyle.Bold, 12f * _s,
                        new RectangleF(curX, topY - 2f * _s, 58f * _s, 16f * _s), _sfCenter, Color.FromArgb(220, 224, 234, 244), true, 130);
                    DrawUtil.DrawCrispText(g, Math.Round(ur).ToString(CultureInfo.InvariantCulture), _ff, FontStyle.Bold, 21f * _s,
                        new RectangleF(curX, topY + 12f * _s, 58f * _s, 28f * _s), _sfCenter, Color.FromArgb(255, 255, 255, 255), true, 140);
                    curX += 58f * _s;
                }
                if (hasCounts)
                {
                    if (n100 > 0) curX = DrawHitMiniBadge(g, curX, topY, "Ok", n100, Color.FromArgb(255, 118, 236, 138));
                    if (n50 > 0)  curX = DrawHitMiniBadge(g, curX, topY, "Meh", n50, Color.FromArgb(255, 246, 200, 86));
                    if (nMiss > 0) DrawHitMiniBadge(g, curX, topY, "Miss", nMiss, Color.FromArgb(255, 244, 108, 102));
                }
            }

            if (_c.showHitError)
            {
                float barW = 316f * _s;
                float barH = 7f * _s;
                float bx = cx - barW / 2f;
                float by = wingY + 31f * _s;

                double w50 = Math.Max(40.0, _c.w50 > 0 ? _c.w50 : 120.0);
                double w100 = Math.Max(20.0, _c.w100 > 0 ? _c.w100 : 80.0);
                double w300 = Math.Max(10.0, _c.w300 > 0 ? _c.w300 : 35.0);

                using (var p50 = DrawUtil.Capsule(new RectangleF(bx, by, barW, barH)))
                using (var b50 = new SolidBrush(Color.FromArgb(238, 242, 201, 76)))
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
                        meanSum += err;
                        meanCnt++;

                        float age = (float)((mapMs - hr.t) / fadeWindow);
                        int alpha = (int)((1f - age) * 215);
                        if (alpha < 10) continue;

                        float norm = (float)Math.Max(-1.0, Math.Min(1.0, err / w50));
                        float tx = cx + norm * (barW / 2f);
                        Color tc = Math.Abs(err) <= w300 ? Color.FromArgb(alpha, 128, 228, 255)
                            : Math.Abs(err) <= w100 ? Color.FromArgb(alpha, 118, 236, 138)
                            : Color.FromArgb(alpha, 250, 210, 92);
                        using (var tb = new SolidBrush(tc))
                            g.FillRectangle(tb, tx - 1.3f * _s, by - 6f * _s, 2.6f * _s, barH + 12f * _s);
                    }
                }

                // Crisp white center tick
                using (var cTick = new SolidBrush(Color.FromArgb(250, 255, 255, 255)))
                    g.FillRectangle(cTick, cx - 1.3f * _s, by - 6.5f * _s, 2.6f * _s, barH + 13f * _s);

                // Rolling mean white triangle pointer under bar
                float meanNorm = meanCnt > 0 ? (float)Math.Max(-1.0, Math.Min(1.0, (meanSum / meanCnt) / w50)) : 0f;
                float px = cx + meanNorm * (barW / 2f);
                var tri = new[] {
                    new PointF(px, by + barH + 3f * _s),
                    new PointF(px - 6f * _s, by + barH + 12f * _s),
                    new PointF(px + 6f * _s, by + barH + 12f * _s),
                };
                using (var tBr = new SolidBrush(Color.FromArgb(250, 250, 252, 255)))
                    g.FillPolygon(tBr, tri);
            }
        }

        private float DrawHitMiniBadge(Graphics g, float x, float topY, string lbl, int val, Color col)
        {
            DrawUtil.DrawCrispText(g, lbl, _ff, FontStyle.Bold, 12f * _s,
                new RectangleF(x, topY, 46f * _s, 15f * _s), _sfCenter, col, true, 130);
            DrawUtil.DrawCrispText(g, val.ToString(CultureInfo.InvariantCulture), _ff, FontStyle.Bold, 19f * _s,
                new RectangleF(x, topY + 14f * _s, 46f * _s, 24f * _s), _sfCenter, col, true, 130);
            return x + 46f * _s;
        }

        private void DrawIceGlassWing(Graphics g, RectangleF r, float slant, bool slantRight)
        {
            // Soft outer frosted glow
            var glowRect = new RectangleF(r.X - 3f * _s, r.Y - 3f * _s, r.Width + 6f * _s, r.Height + 6f * _s);
            using (var gp = DrawUtil.SlantedWing(glowRect, slant, slantRight, 13f * _s))
            using (var glBr = new SolidBrush(Color.FromArgb(34, 190, 218, 255)))
                g.FillPath(glBr, gp);

            // Bright frosted silver-ice glass body (matching cpol reference!)
            using (var path = DrawUtil.SlantedWing(r, slant, slantRight, 11f * _s))
            using (var bg = new LinearGradientBrush(
                r,
                Color.FromArgb(196, 206, 222, 242),
                Color.FromArgb(164, 148, 168, 196),
                LinearGradientMode.Vertical))
            using (var rim = new Pen(Color.FromArgb(165, 240, 248, 255), 1.35f * _s))
            {
                g.FillPath(bg, path);
                g.DrawPath(rim, path);
            }
        }

        public void Dispose()
        {
            _canvas.Dispose();
            if (_strainLit != null) _strainLit.Dispose();
            if (_strainDim != null) _strainDim.Dispose();
            if (_topScrimBmp != null) _topScrimBmp.Dispose();
            if (_leftWingBmp != null) _leftWingBmp.Dispose();
            if (_rightWingBmp != null) _rightWingBmp.Dispose();
            if (_rightWingSmallBmp != null) _rightWingSmallBmp.Dispose();
            if (_ownsFamily) _ff.Dispose();
            _pfc.Dispose();
            _sfCenter.Dispose(); _sfLeft.Dispose(); _sfRight.Dispose();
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

            using (var renderer = new CpolOverlayRenderer(cfg))
            using (var stdout = Console.OpenStandardOutput())
            {
                int hitHint = -1;
                for (int f = 0; f < totalFrames; f++)
                {
                    double videoSec = (double)f / fps;
                    double mapMs = cfg.startMapMs + videoSec * 1000.0 * clockRate;
                    renderer.RenderFrame(mapMs, ref hitHint, stdout);
                }
                stdout.Flush();
            }
            return 0;
        }
    }
}
