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
            if (tot <= 0) return "SS";
            if (n100 == 0 && n50 == 0 && nMiss == 0) return "SS";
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
                case "S":  return Color.FromArgb(255, 255, 212, 77);
                case "A":  return Color.FromArgb(255, 108, 224, 130);
                case "B":  return Color.FromArgb(255, 102, 179, 255);
                case "C":  return Color.FromArgb(255, 192, 132, 252);
                default:   return Color.FromArgb(255, 240, 106, 99);
            }
        }
    }

    internal sealed class CpolOverlayRenderer : IDisposable
    {
        private readonly OverlayConfig _c;
        private readonly int _w;
        private readonly int _h;
        private readonly float _s; // scale relative to 1920x1080

        private readonly Bitmap _canvas;
        private readonly byte[] _rowBuf;

        private readonly Bitmap _strainLit;
        private readonly Bitmap _strainDim;
        private readonly RectangleF _strainPlotRect;

        // Reusable fonts & brushes
        private readonly Font _fTopBold;
        private readonly Font _fTopVal;
        private readonly Font _fTopSub;
        private readonly Font _fGrade;
        private readonly Font _fLegend;
        private readonly Font _fKeyBpm;
        private readonly Font _fKeyCnt;
        private readonly Font _fKeyLbl;
        private readonly Font _fCombo;
        private readonly Font _fUrLbl;
        private readonly Font _fUrVal;
        private readonly Font _fHitLbl;
        private readonly Font _fHitVal;
        private readonly Font _fPpBig;
        private readonly Font _fPpSub;

        private readonly StringFormat _sfCenter;
        private readonly StringFormat _sfLeft;
        private readonly StringFormat _sfRight;

        public CpolOverlayRenderer(OverlayConfig cfg)
        {
            _c = cfg;
            _w = Math.Max(320, cfg.width > 0 ? cfg.width : 1920);
            _h = Math.Max(180, cfg.height > 0 ? cfg.height : 1080);
            _s = _w / 1920f;

            _canvas = new Bitmap(_w, _h, PixelFormat.Format32bppPArgb);
            _rowBuf = new byte[_w * _h * 4];

            string uiFont = "Segoe UI";
            _fTopBold = new Font(uiFont, 15.5f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fTopVal  = new Font(uiFont, 15.5f * _s, FontStyle.Regular, GraphicsUnit.Pixel);
            _fTopSub  = new Font(uiFont, 12.5f * _s, FontStyle.Regular, GraphicsUnit.Pixel);
            _fGrade   = new Font(uiFont, 17.5f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fLegend  = new Font(uiFont, 11f * _s, FontStyle.Regular, GraphicsUnit.Pixel);
            _fKeyBpm  = new Font(uiFont, 14f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fKeyCnt  = new Font(uiFont, 11.5f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fKeyLbl  = new Font(uiFont, 10.5f * _s, FontStyle.Regular, GraphicsUnit.Pixel);
            _fCombo   = new Font(uiFont, 21f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fUrLbl   = new Font(uiFont, 10.5f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fUrVal   = new Font(uiFont, 17.5f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fHitLbl  = new Font(uiFont, 10.5f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fHitVal  = new Font(uiFont, 14.5f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fPpBig   = new Font(uiFont, 20f * _s, FontStyle.Bold, GraphicsUnit.Pixel);
            _fPpSub   = new Font(uiFont, 15f * _s, FontStyle.Regular, GraphicsUnit.Pixel);

            _sfCenter = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
            _sfLeft   = new StringFormat { Alignment = StringAlignment.Near, LineAlignment = StringAlignment.Center };
            _sfRight  = new StringFormat { Alignment = StringAlignment.Far, LineAlignment = StringAlignment.Center };

            // Pre-bake strain graph layers (lit + dimmed) once!
            _strainPlotRect = new RectangleF(24f * _s, 82f * _s, 272f * _s, 106f * _s);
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
                g.SmoothingMode = SmoothingMode.AntiAlias;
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

                int aAim = lit ? 165 : 52;
                int aSpd = lit ? 185 : 55;
                int aRed = lit ? 195 : 55;
                int aStk = lit ? 235 : 85;

                using (var bAim = new SolidBrush(Color.FromArgb(aAim, 108, 201, 110)))
                using (var bSpd = new SolidBrush(Color.FromArgb(aSpd, 224, 230, 238)))
                using (var bRed = new SolidBrush(Color.FromArgb(aRed, 229, 83, 75)))
                using (var pTop = new Pen(Color.FromArgb(aStk, 142, 235, 144), 1.6f * _s))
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

            // Binary search last event starting <= mapMs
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

            // Rolling BPM over recent taps within 1.1s real time (max 8 taps)
            int first = last;
            while (first > 0 && last - first < 7 && (evs[last].s - evs[first - 1].s) / clockRate < 1100)
                first--;
            int intervals = last - first;
            if (intervals <= 0) return 0;

            double spanReal = (evs[last].s - evs[first].s) / clockRate;
            if (spanReal < 25) return 0;
            double avgDelta = spanReal / intervals;
            // In osu! standard alternating streams, 1 key press = 2 1/4-notes -> 30000 / avgDelta = stream BPM
            double bpm = 30000.0 / avgDelta;
            if (bpm > 420) bpm = 420;
            return bpm;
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
                g.InterpolationMode = InterpolationMode.Bilinear;
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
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

            // Stream raw BGRA frame to stdout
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

        // 1. Sleek Floating Monochrome Top Bar (NO nickname, NO avatar, NO ranks!)
        private void DrawTopBar(Graphics g, double bpm, int score, double acc, string grade, double hp, double progress)
        {
            float bw = 540f * _s;
            float bh = 44f * _s;
            float bx = (_w - bw) / 2f;
            float by = 14f * _s;
            var rect = new RectangleF(bx, by, bw, bh);

            using (var path = DrawUtil.RoundedRect(rect, 14f * _s))
            using (var bg = new SolidBrush(Color.FromArgb(196, 16, 18, 22)))
            using (var rim = new Pen(Color.FromArgb(62, 255, 255, 255), 1.1f * _s))
            {
                g.FillPath(bg, path);
                g.DrawPath(rim, path);

                // Clip inner area for thin sleek HP/progress rail along the bottom edge of the pill
                if (_c.showHpBar)
                {
                    var oldClip = g.Clip;
                    g.SetClip(path);
                    float railH = 3.2f * _s;
                    float railY = rect.Bottom - railH;
                    using (var track = new SolidBrush(Color.FromArgb(42, 255, 255, 255)))
                        g.FillRectangle(track, rect.X, railY, rect.Width, railH);
                    // Left half = HP, Right half = Song Progress
                    float halfW = rect.Width * 0.5f;
                    using (var hpBr = new SolidBrush(Color.FromArgb(225, 185, 215, 255)))
                        g.FillRectangle(hpBr, rect.X, railY, halfW * (float)Math.Max(0, Math.Min(1, hp)), railH);
                    using (var prBr = new SolidBrush(Color.FromArgb(205, 232, 236, 242)))
                        g.FillRectangle(prBr, rect.X + halfW, railY, halfW * (float)progress, railH);
                    g.Clip = oldClip;
                }
            }

            float cy = by + (bh - 2f * _s) / 2f;
            // Star rating icon + value
            using (var sp = DrawUtil.StarPath(bx + 24f * _s, cy, 7.5f * _s, 3.3f * _s))
            using (var sBr = new SolidBrush(Color.FromArgb(255, 240, 242, 246)))
                g.FillPath(sBr, sp);

            using (var white = new SolidBrush(Color.FromArgb(245, 244, 246, 250)))
            using (var muted = new SolidBrush(Color.FromArgb(185, 196, 204, 216)))
            using (var divPen = new Pen(Color.FromArgb(55, 255, 255, 255), 1f * _s))
            {
                g.DrawString(_c.stars.ToString("0.00", CultureInfo.InvariantCulture), _fTopBold, white,
                    new RectangleF(bx + 36f * _s, by, 68f * _s, bh - 2f * _s), _sfLeft);

                g.DrawString(Math.Round(bpm).ToString(CultureInfo.InvariantCulture) + " bpm", _fTopVal, muted,
                    new RectangleF(bx + 108f * _s, by, 108f * _s, bh - 2f * _s), _sfLeft);

                // Subtle center divider
                float midX = bx + bw * 0.44f;
                g.DrawLine(divPen, midX, by + 10f * _s, midX, by + bh - 12f * _s);

                if (_c.showScore)
                {
                    g.DrawString(DrawUtil.FormatScore(score), _fTopBold, white,
                        new RectangleF(midX + 14f * _s, by, 134f * _s, bh - 2f * _s), _sfRight);

                    g.DrawString(acc.ToString("0.00", CultureInfo.InvariantCulture) + "%", _fTopVal, white,
                        new RectangleF(midX + 154f * _s, by, 86f * _s, bh - 2f * _s), _sfRight);

                    using (var grBr = new SolidBrush(DrawUtil.GradeColor(grade)))
                    {
                        g.DrawString(grade, _fGrade, grBr,
                            new RectangleF(rect.Right - 44f * _s, by, 34f * _s, bh - 2f * _s), _sfCenter);
                    }
                }
            }
        }

        // 2. Left Stacked Strain Graph (aim / speed / reading + playhead sweep)
        private void DrawStrainGraph(Graphics g, double progress)
        {
            var card = new RectangleF(16f * _s, 72f * _s, 288f * _s, 144f * _s);
            using (var path = DrawUtil.RoundedRect(card, 12f * _s))
            using (var bg = new SolidBrush(Color.FromArgb(162, 14, 16, 20)))
            using (var rim = new Pen(Color.FromArgb(46, 255, 255, 255), 1f * _s))
            {
                g.FillPath(bg, path);
                g.DrawPath(rim, path);
            }

            float splitX = _strainPlotRect.X + _strainPlotRect.Width * (float)progress;
            var oldClip = g.Clip;

            // Dimmed unplayed portion
            g.SetClip(new RectangleF(splitX, _strainPlotRect.Y, _strainPlotRect.Right - splitX + 2f, _strainPlotRect.Height + 2f));
            g.DrawImage(_strainDim, _strainPlotRect);

            // Lit played portion
            g.SetClip(new RectangleF(_strainPlotRect.X, _strainPlotRect.Y, splitX - _strainPlotRect.X, _strainPlotRect.Height + 2f));
            g.DrawImage(_strainLit, _strainPlotRect);

            g.Clip = oldClip;

            // Playhead vertical line
            using (var phPen = new Pen(Color.FromArgb(190, 255, 255, 255), 1.3f * _s))
                g.DrawLine(phPen, splitX, _strainPlotRect.Y + 4f * _s, splitX, _strainPlotRect.Bottom);

            // Legend row: aim | speed | reading
            float ly = _strainPlotRect.Bottom + 13f * _s;
            DrawLegendItem(g, 32f * _s, ly, Color.FromArgb(255, 108, 201, 110), "aim");
            DrawLegendItem(g, 108f * _s, ly, Color.FromArgb(255, 232, 236, 242), "speed");
            DrawLegendItem(g, 200f * _s, ly, Color.FromArgb(255, 229, 83, 75), "reading");
        }

        private void DrawLegendItem(Graphics g, float x, float cy, Color col, string text)
        {
            using (var pill = DrawUtil.RoundedRect(new RectangleF(x, cy - 3f * _s, 14f * _s, 6f * _s), 3f * _s))
            using (var br = new SolidBrush(col))
            using (var txtBr = new SolidBrush(Color.FromArgb(215, 225, 230, 238)))
            {
                g.FillPath(br, pill);
                g.DrawString(text, _fLegend, txtBr, new RectangleF(x + 19f * _s, cy - 9f * _s, 66f * _s, 18f * _s), _sfLeft);
            }
        }

        // 3. Right Scrolling Key Tap Visualizer + Live Per-Key BPM (cpol style!)
        private void DrawKeyVisualizer(Graphics g, double mapMs)
        {
            float laneW = 248f * _s;
            float laneH = 40f * _s;
            float gap = 10f * _s;
            float rightEdge = _w - 68f * _s;
            float laneX = rightEdge - laneW;
            float topY = _h * 0.455f;

            DrawKeyLane(g, _c.k1Events, mapMs, laneX, topY, laneW, laneH, "k1");
            DrawKeyLane(g, _c.k2Events, mapMs, laneX, topY + laneH + gap, laneW, laneH, "k2");
        }

        private void DrawKeyLane(Graphics g, KeyEvent[] evs, double mapMs, float x, float y, float w, float h, string label)
        {
            int count;
            bool held;
            double bpm = ComputeKeyBpm(evs, mapMs, out count, out held);
            double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
            double windowMapMs = 1350.0 * clockRate; // 1.35s real-time scrolling trail

            // Draw scrolling rounded tap pills (right -> left, smooth fade on left edge!)
            if (evs != null && evs.Length > 0)
            {
                double minVisible = mapMs - windowMapMs;
                // Find last event starting <= mapMs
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
                    float bw = Math.Max(11f * _s, xRight - xLeft);
                    xLeft = xRight - bw;
                    if (xLeft < x) { bw -= (x - xLeft); xLeft = x; }
                    if (bw < 2f) continue;

                    // Fade out smoothly across left 45% of lane
                    float normPos = Math.Max(0f, Math.Min(1f, (xRight - x) / w));
                    float alphaFactor = normPos < 0.45f ? (normPos / 0.45f) : 1f;
                    int alpha = (int)(178 * alphaFactor);
                    if (alpha < 6) continue;

                    var r = new RectangleF(xLeft, y + 3f * _s, bw, h - 6f * _s);
                    using (var p = DrawUtil.RoundedRect(r, 6f * _s))
                    using (var br = new SolidBrush(Color.FromArgb(alpha, 210, 218, 232)))
                        g.FillPath(br, p);
                }
            }

            // Crisp active vertical bar on the right end of the lane
            float barX = x + w + 5f * _s;
            using (var barPath = DrawUtil.RoundedRect(new RectangleF(barX, y + 2f * _s, 5.5f * _s, h - 4f * _s), 2.8f * _s))
            using (var barBr = new SolidBrush(held ? Color.FromArgb(255, 255, 255, 255) : Color.FromArgb(145, 210, 216, 226)))
                g.FillPath(barBr, barPath);

            // Live tapping BPM overlaid cleanly near the right end of the lane (exact cpol placement!)
            if (_c.showTapBpm && bpm >= 25)
            {
                string bpmText = Math.Round(bpm).ToString(CultureInfo.InvariantCulture) + "bpm";
                var bpmRect = new RectangleF(x + w - 96f * _s, y, 88f * _s, h);
                using (var sh = new SolidBrush(Color.FromArgb(170, 0, 0, 0)))
                using (var fg = new SolidBrush(Color.FromArgb(245, 250, 252, 255)))
                {
                    g.DrawString(bpmText, _fKeyBpm, sh, new RectangleF(bpmRect.X + 1f * _s, bpmRect.Y + 1f * _s, bpmRect.Width, bpmRect.Height), _sfRight);
                    g.DrawString(bpmText, _fKeyBpm, fg, bpmRect, _sfRight);
                }
            }

            // Total presses + k1/k2 label on the right
            using (var cBr = new SolidBrush(Color.FromArgb(245, 240, 244, 250)))
            using (var lBr = new SolidBrush(Color.FromArgb(205, 198, 206, 218)))
            {
                g.DrawString(count.ToString(CultureInfo.InvariantCulture), _fKeyCnt, cBr,
                    new RectangleF(barX + 10f * _s, y + 2f * _s, 52f * _s, h * 0.48f), _sfLeft);
                g.DrawString(label, _fKeyLbl, lBr,
                    new RectangleF(barX + 10f * _s, y + h * 0.48f, 52f * _s, h * 0.48f), _sfLeft);
            }
        }

        // 4. Bottom Center Bar: Frosted Combo Pill + Transparent Hit Error Bar & UR + Frosted PP/FC Pill
        private void DrawBottomBar(Graphics g, double mapMs, int hitIdx, int combo, double ur, int n100, int n50, int nMiss, int pp, int fcPp)
        {
            float cx = _w / 2f;
            float baseY = _h - 56f * _s;

            // Left frosted glass Combo pill
            if (_c.showCombo)
            {
                float cw = 114f * _s;
                float ch = 40f * _s;
                var cr = new RectangleF(cx - 278f * _s, baseY + 4f * _s, cw, ch);
                DrawGlassPill(g, cr);
                using (var br = new SolidBrush(Color.FromArgb(250, 248, 250, 255)))
                    g.DrawString(combo.ToString(CultureInfo.InvariantCulture) + "x", _fCombo, br, cr, _sfCenter);
            }

            // Right frosted glass PP / FC PP pill
            if (_c.showPP || _c.showFcPP)
            {
                float pw = (_c.showPP && _c.showFcPP) ? 186f * _s : 118f * _s;
                float ph = 40f * _s;
                var pr = new RectangleF(cx + 164f * _s, baseY + 4f * _s, pw, ph);
                DrawGlassPill(g, pr);

                using (var brHi = new SolidBrush(Color.FromArgb(250, 250, 252, 255)))
                using (var brDim = new SolidBrush(Color.FromArgb(195, 224, 232, 244)))
                {
                    if (_c.showPP && _c.showFcPP)
                    {
                        string leftStr = pp.ToString(CultureInfo.InvariantCulture);
                        string rightStr = " / " + fcPp.ToString(CultureInfo.InvariantCulture) + "pp";
                        var szL = g.MeasureString(leftStr, _fPpBig);
                        var szR = g.MeasureString(rightStr, _fPpSub);
                        float sx = pr.X + (pr.Width - (szL.Width + szR.Width - 6f * _s)) / 2f;
                        g.DrawString(leftStr, _fPpBig, brHi, new RectangleF(sx, pr.Y, szL.Width + 4f, pr.Height), _sfLeft);
                        g.DrawString(rightStr, _fPpSub, brDim, new RectangleF(sx + szL.Width - 6f * _s, pr.Y + 1.5f * _s, szR.Width + 6f, pr.Height), _sfLeft);
                    }
                    else if (_c.showPP)
                    {
                        g.DrawString(pp.ToString(CultureInfo.InvariantCulture) + "pp", _fPpBig, brHi, pr, _sfCenter);
                    }
                    else
                    {
                        g.DrawString(fcPp.ToString(CultureInfo.InvariantCulture) + " FC", _fPpBig, brHi, pr, _sfCenter);
                    }
                }
            }

            // Center TRANSPARENT UR + Hit Counters + Slim Hit Error Bar (zero dark box over playfield border!)
            if (_c.showUR || _c.showHitCounter)
            {
                float topY = baseY - 12f * _s;
                // Build compact center cluster: UR + optional 100/50/Miss
                float itemX = cx - 44f * _s;
                if (_c.showUR)
                {
                    using (var lblBr = new SolidBrush(Color.FromArgb(175, 210, 218, 230)))
                    using (var valBr = new SolidBrush(Color.FromArgb(250, 248, 250, 255)))
                    {
                        float ux = (_c.showHitCounter && (n100 > 0 || n50 > 0 || nMiss > 0)) ? (cx - 46f * _s) : cx;
                        g.DrawString("UR", _fUrLbl, lblBr, new RectangleF(ux - 26f * _s, topY, 52f * _s, 14f * _s), _sfCenter);
                        g.DrawString(Math.Round(ur).ToString(CultureInfo.InvariantCulture), _fUrVal, valBr,
                            new RectangleF(ux - 34f * _s, topY + 12f * _s, 68f * _s, 22f * _s), _sfCenter);
                        itemX = ux + 40f * _s;
                    }
                }
                if (_c.showHitCounter)
                {
                    if (n100 > 0) itemX = DrawHitMiniBadge(g, itemX, topY, "Ok", n100, Color.FromArgb(255, 108, 224, 130));
                    if (n50 > 0)  itemX = DrawHitMiniBadge(g, itemX, topY, "Meh", n50, Color.FromArgb(255, 245, 196, 81));
                    if (nMiss > 0) DrawHitMiniBadge(g, itemX, topY, "Miss", nMiss, Color.FromArgb(255, 240, 106, 99));
                }
            }

            if (_c.showHitError)
            {
                float barW = 266f * _s;
                float barH = 6f * _s;
                float bx = cx - barW / 2f;
                float by = baseY + 29f * _s;

                double w50 = Math.Max(40.0, _c.w50 > 0 ? _c.w50 : 120.0);
                double w100 = Math.Max(20.0, _c.w100 > 0 ? _c.w100 : 80.0);
                double w300 = Math.Max(10.0, _c.w300 > 0 ? _c.w300 : 35.0);

                // Transparent-background slim colored zones (50 amber, 100 green, 300 cyan)
                using (var b50 = new SolidBrush(Color.FromArgb(230, 232, 185, 56)))
                using (var b100 = new SolidBrush(Color.FromArgb(235, 84, 204, 104)))
                using (var b300 = new SolidBrush(Color.FromArgb(245, 59, 184, 245)))
                {
                    using (var p50 = DrawUtil.RoundedRect(new RectangleF(bx, by, barW, barH), 3f * _s))
                        g.FillPath(b50, p50);

                    float w100Px = barW * (float)Math.Min(1.0, w100 / w50);
                    g.FillRectangle(b100, cx - w100Px / 2f, by, w100Px, barH);

                    float w300Px = barW * (float)Math.Min(1.0, w300 / w50);
                    g.FillRectangle(b300, cx - w300Px / 2f, by, w300Px, barH);
                }

                // Live fading hit ticks over last 3.5s real time + rolling mean pointer
                double clockRate = _c.clockRate > 0 ? _c.clockRate : 1.0;
                double fadeWindow = 3500.0 * clockRate;
                double meanSum = 0;
                int meanCnt = 0;

                if (_c.hitResults != null && hitIdx >= 0)
                {
                    for (int i = hitIdx; i >= 0 && i > hitIdx - 45; i--)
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
                        Color tc = Math.Abs(err) <= w300 ? Color.FromArgb(alpha, 120, 224, 255)
                            : Math.Abs(err) <= w100 ? Color.FromArgb(alpha, 118, 232, 134)
                            : Color.FromArgb(alpha, 248, 206, 86);
                        using (var tb = new SolidBrush(tc))
                            g.FillRectangle(tb, tx - 1.2f * _s, by - 5.5f * _s, 2.4f * _s, barH + 11f * _s);
                    }
                }

                // Center white tick
                using (var cTick = new SolidBrush(Color.FromArgb(245, 255, 255, 255)))
                    g.FillRectangle(cTick, cx - 1.2f * _s, by - 6f * _s, 2.4f * _s, barH + 12f * _s);

                // Rolling mean white triangle pointer under bar
                float meanNorm = meanCnt > 0 ? (float)Math.Max(-1.0, Math.Min(1.0, (meanSum / meanCnt) / w50)) : 0f;
                float px = cx + meanNorm * (barW / 2f);
                var tri = new[] {
                    new PointF(px, by + barH + 3f * _s),
                    new PointF(px - 5.5f * _s, by + barH + 11f * _s),
                    new PointF(px + 5.5f * _s, by + barH + 11f * _s),
                };
                using (var tBr = new SolidBrush(Color.FromArgb(245, 248, 250, 255)))
                    g.FillPolygon(tBr, tri);
            }
        }

        private float DrawHitMiniBadge(Graphics g, float x, float topY, string lbl, int val, Color col)
        {
            using (var lb = new SolidBrush(col))
            using (var vb = new SolidBrush(Color.FromArgb(245, 248, 250, 255)))
            {
                g.DrawString(lbl, _fHitLbl, lb, new RectangleF(x, topY, 38f * _s, 14f * _s), _sfCenter);
                g.DrawString(val.ToString(CultureInfo.InvariantCulture), _fHitVal, vb,
                    new RectangleF(x, topY + 13f * _s, 38f * _s, 20f * _s), _sfCenter);
            }
            return x + 38f * _s;
        }

        private void DrawGlassPill(Graphics g, RectangleF r)
        {
            using (var path = DrawUtil.RoundedRect(r, 11f * _s))
            using (var bg = new LinearGradientBrush(r, Color.FromArgb(148, 178, 198, 224), Color.FromArgb(108, 116, 134, 158), LinearGradientMode.Vertical))
            using (var rim = new Pen(Color.FromArgb(135, 232, 242, 255), 1.2f * _s))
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
            _fTopBold.Dispose(); _fTopVal.Dispose(); _fTopSub.Dispose(); _fGrade.Dispose();
            _fLegend.Dispose(); _fKeyBpm.Dispose(); _fKeyCnt.Dispose(); _fKeyLbl.Dispose();
            _fCombo.Dispose(); _fUrLbl.Dispose(); _fUrVal.Dispose();
            _fHitLbl.Dispose(); _fHitVal.Dispose(); _fPpBig.Dispose(); _fPpSub.Dispose();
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
