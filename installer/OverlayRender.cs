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

    public sealed class MonthlyPlaycount
    {
        public string date { get; set; }
        public int count { get; set; }
    }

    public sealed class IntroPlayerInfo
    {
        public string username { get; set; }
        public string countryCode { get; set; }
        public string countryName { get; set; }
        public bool isSupporter { get; set; }
        public int globalRank { get; set; }
        public int countryRank { get; set; }
        public int pp { get; set; }
        public int playCount { get; set; }
        public int playHours { get; set; }
        public string avatarPath { get; set; }
        public string coverPath { get; set; }
        public MonthlyPlaycount[] monthlyPlaycounts { get; set; }
    }

    public sealed class IntroBeatmapInfo
    {
        public string title { get; set; }
        public string artist { get; set; }
        public string version { get; set; }
        public string creator { get; set; }
        public string status { get; set; }
        public int favs { get; set; }
        public int plays { get; set; }
        public string coverPath { get; set; }
        public string mapperAvatarPath { get; set; }
        public double[] failCurve { get; set; }
        public double effAr { get; set; }
        public double arMs { get; set; }
        public double effOd { get; set; }
        public double odMs { get; set; }
        public double cs { get; set; }
        public double hp { get; set; }
        public int bpm { get; set; }
    }

    public sealed class LocalRecord
    {
        public string id { get; set; }
        public string player { get; set; }
        public int score { get; set; }
        public int maxCombo { get; set; }
        public double acc { get; set; }
        public int pp { get; set; }
        public string grade { get; set; }
        public int misses { get; set; }
        public string[] mods { get; set; }
        public string avatarPath { get; set; }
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
        public double rawDurationSec { get; set; }
        public double startMapMs { get; set; }
        public double clockRate { get; set; }
        public double stars { get; set; }
        public double w300 { get; set; }
        public double w100 { get; set; }
        public double w50 { get; set; }
        public double mapStart { get; set; }
        public double mapEnd { get; set; }
        public int fcFullPP { get; set; }
        public int finalTotalScore { get; set; }
        public string fontsDir { get; set; }
        public string skinBorderPath { get; set; }
        public string rankingSpritePath { get; set; }
        public string fallbackRankingSpritePath { get; set; }
        public string bgPath { get; set; }
        public bool showResultsScreen { get; set; }
        public bool showIntroCard { get; set; }
        public double introDurationSec { get; set; }
        public IntroPlayerInfo introPlayer { get; set; }
        public IntroBeatmapInfo introBeatmap { get; set; }
        public string playerAvatarPath { get; set; }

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

        public static string FormatCompactScore(int score)
        {
            if (score >= 1000000) return (score / 1000000.0).ToString("0.0", CultureInfo.InvariantCulture) + "M";
            if (score >= 10000) return (score / 1000.0).ToString("0.0", CultureInfo.InvariantCulture) + "K";
            return FormatScore(score);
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
                case "SS": case "X": case "XH": return Color.FromArgb(255, 255, 224, 102);
                case "S":  case "SH": return Color.FromArgb(255, 255, 200, 62);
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

        public static Color ModColor(string mod)
        {
            switch ((mod ?? "").ToUpperInvariant())
            {
                case "HD": return Color.FromArgb(255, 214, 174, 72);
                case "HR": return Color.FromArgb(255, 214, 92, 98);
                case "DT": return Color.FromArgb(255, 114, 128, 224);
                case "NC": return Color.FromArgb(255, 162, 108, 232);
                case "FL": return Color.FromArgb(255, 168, 176, 194);
                case "EZ": return Color.FromArgb(255, 96, 196, 120);
                case "HT": return Color.FromArgb(255, 92, 168, 216);
                case "NF": return Color.FromArgb(255, 118, 174, 214);
                case "SD": case "PF": return Color.FromArgb(255, 228, 188, 72);
                default:   return Color.FromArgb(255, 138, 146, 164);
            }
        }

        // 100% Anti-Aliased rounded square avatar using TextureBrush + FillPath (zero jagged GDI+ SetClip corners!)
        public static Bitmap LoadRoundedSquareAvatar(string path, int sizePx, float radiusPx)
        {
            if (string.IsNullOrWhiteSpace(path) || !File.Exists(path)) return null;
            try
            {
                using (var raw = new Bitmap(path))
                using (var sq = new Bitmap(sizePx, sizePx, PixelFormat.Format32bppPArgb))
                {
                    using (var sg = Graphics.FromImage(sq))
                    {
                        sg.SmoothingMode = SmoothingMode.HighQuality;
                        sg.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        sg.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        sg.Clear(Color.Transparent);
                        float ir = (float)raw.Width / Math.Max(1, raw.Height);
                        float dw = sizePx, dh = sizePx, dx = 0, dy = 0;
                        if (ir > 1f) { dw = sizePx * ir; dx = (sizePx - dw) * 0.5f; }
                        else { dh = sizePx / ir; dy = (sizePx - dh) * 0.5f; }
                        sg.DrawImage(raw, dx, dy, dw, dh);
                    }
                    var outBmp = new Bitmap(sizePx, sizePx, PixelFormat.Format32bppPArgb);
                    using (var g = Graphics.FromImage(outBmp))
                    using (var clip = RoundedRect(new RectangleF(0.5f, 0.5f, sizePx - 1f, sizePx - 1f), radiusPx))
                    using (var tb = new TextureBrush(sq, WrapMode.Clamp))
                    {
                        g.SmoothingMode = SmoothingMode.HighQuality;
                        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        g.Clear(Color.Transparent);
                        g.FillPath(tb, clip);
                    }
                    return outBmp;
                }
            }
            catch { return null; }
        }

        // 100% Anti-Aliased rounded cover thumbnail using TextureBrush + FillPath
        public static void DrawRoundedCoverImageAA(Graphics g, Image raw, RectangleF dest, float rad)
        {
            int w = Math.Max(4, (int)Math.Ceiling(dest.Width));
            int h = Math.Max(4, (int)Math.Ceiling(dest.Height));
            using (var tmp = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
            {
                using (var tg = Graphics.FromImage(tmp))
                {
                    tg.SmoothingMode = SmoothingMode.HighQuality;
                    tg.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    tg.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    float ir = (float)raw.Width / Math.Max(1, raw.Height);
                    float cr = (float)w / h;
                    float dw = w, dh = h, dx = 0, dy = 0;
                    if (ir > cr) { dw = h * ir; dx = (w - dw) * 0.5f; }
                    else { dh = w / ir; dy = (h - dh) * 0.5f; }
                    tg.DrawImage(raw, dx, dy, dw, dh);
                }
                using (var tb = new TextureBrush(tmp, WrapMode.Clamp))
                using (var path = RoundedRect(new RectangleF(0.5f, 0.5f, w - 1f, h - 1f), rad))
                {
                    var old = g.Transform;
                    g.TranslateTransform(dest.X, dest.Y);
                    g.FillPath(tb, path);
                    g.Transform = old;
                }
            }
        }

        // 100% Anti-Aliased frosted blurred header card using TextureBrush + FillPath (ZERO jagged corners!)
        public static Bitmap LoadCoverBlurred(string path, int w, int h, float radiusPx, Color tintTop, Color tintBot)
        {
            using (var tmp = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
            {
                using (var tg = Graphics.FromImage(tmp))
                {
                    tg.SmoothingMode = SmoothingMode.HighQuality;
                    tg.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    tg.PixelOffsetMode = PixelOffsetMode.HighQuality;

                    using (var baseBr = new LinearGradientBrush(new Rectangle(0, 0, w, h),
                        Color.FromArgb(245, 76, 82, 94), Color.FromArgb(245, 62, 68, 78), LinearGradientMode.Horizontal))
                        tg.FillRectangle(baseBr, 0, 0, w, h);

                    if (!string.IsNullOrWhiteSpace(path) && File.Exists(path))
                    {
                        try
                        {
                            using (var raw = new Bitmap(path))
                            {
                                int sw = Math.Max(24, w / 16);
                                int sh = Math.Max(12, h / 16);
                                using (var tiny = new Bitmap(sw, sh, PixelFormat.Format32bppPArgb))
                                {
                                    using (var mg = Graphics.FromImage(tiny))
                                    {
                                        mg.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                        float ir = (float)raw.Width / Math.Max(1, raw.Height);
                                        float cr = (float)sw / sh;
                                        float dw = sw, dh = sh, dx = 0, dy = 0;
                                        if (ir > cr) { dw = sh * ir; dx = (sw - dw) * 0.5f; }
                                        else { dh = sw / ir; dy = (sh - dh) * 0.5f; }
                                        mg.DrawImage(raw, dx, dy, dw, dh);
                                    }
                                    tg.DrawImage(tiny, new Rectangle(0, 0, w, h));
                                }
                            }
                        }
                        catch { }
                    }

                    using (var tint = new LinearGradientBrush(new Rectangle(0, 0, w, h), tintTop, tintBot, LinearGradientMode.Vertical))
                        tg.FillRectangle(tint, 0, 0, w, h);
                }

                var bmp = new Bitmap(w, h, PixelFormat.Format32bppPArgb);
                using (var g = Graphics.FromImage(bmp))
                using (var clip = RoundedRect(new RectangleF(0.6f, 0.6f, w - 1.2f, h - 1.2f), radiusPx))
                using (var tb = new TextureBrush(tmp, WrapMode.Clamp))
                {
                    g.SmoothingMode = SmoothingMode.HighQuality;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.Clear(Color.Transparent);
                    g.FillPath(tb, clip);
                    using (var rim = new Pen(Color.FromArgb(72, 255, 255, 255), 1.2f))
                        g.DrawPath(rim, clip);
                }
                return bmp;
            }
        }

        // Square iconic vector Mod Badges overlapping slightly with drop shadow (ZERO plain letters!)
        public static void DrawModIconStack(Graphics g, string[] mods, float x, float cy, float size, float alpha, bool alignRight)
        {
            if (mods == null || mods.Length == 0 || alpha <= 0.03f) return;
            var clean = new List<string>();
            for (int i = 0; i < mods.Length; i++)
            {
                string m = (mods[i] ?? "").Trim().ToUpperInvariant();
                if (string.IsNullOrEmpty(m) || m == "CL" || m == "LAZER" || m == "NM") continue;
                if (!clean.Contains(m)) clean.Add(m);
            }
            if (clean.Count == 0) return;
            int cnt = Math.Min(4, clean.Count);
            float step = size * 0.74f; // ~26% clean overlap!
            float totalW = size + (cnt - 1) * step;
            float startX = alignRight ? (x - totalW) : x;
            float y = cy - size * 0.5f;
            float rad = size * 0.24f;

            for (int i = 0; i < cnt; i++)
            {
                string mod = clean[i];
                float bx = startX + i * step;
                Color mc = ModColor(mod);

                // Soft shadow cast behind & onto previous overlapping badge!
                if (i > 0 || size >= 32f)
                {
                    using (var shP = RoundedRect(new RectangleF(bx - size * 0.08f, y + size * 0.06f, size, size), rad))
                    using (var shBr = new SolidBrush(Color.FromArgb((int)(145 * alpha), 0, 0, 0)))
                        g.FillPath(shBr, shP);
                }

                // Tinted dark-glass square badge
                var rect = new RectangleF(bx, y, size, size);
                using (var path = RoundedRect(rect, rad))
                using (var bg = new LinearGradientBrush(rect,
                    Color.FromArgb((int)(225 * alpha), (int)(mc.R * 0.42), (int)(mc.G * 0.42), (int)(mc.B * 0.42)),
                    Color.FromArgb((int)(235 * alpha), (int)(mc.R * 0.24), (int)(mc.G * 0.24), (int)(mc.B * 0.24)),
                    LinearGradientMode.Vertical))
                using (var rim = new Pen(Color.FromArgb((int)(210 * alpha), mc.R, mc.G, mc.B), Math.Max(1.0f, size * 0.048f)))
                {
                    g.FillPath(bg, path);
                    g.DrawPath(rim, path);
                }

                // Crisp white/tinted vector symbol inside the square
                float icx = bx + size * 0.5f;
                float icy = y + size * 0.5f;
                float r = size * 0.28f;
                Color fg = Color.FromArgb((int)(248 * alpha), Math.Min(255, mc.R + 95), Math.Min(255, mc.G + 95), Math.Min(255, mc.B + 95));
                float sw = Math.Max(1.4f, size * 0.085f);

                using (var pen = new Pen(fg, sw) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                using (var br = new SolidBrush(fg))
                {
                    if (mod == "DT")
                    {
                        // Sleek double fast-forward arrows >>
                        g.FillPolygon(br, new[] { new PointF(icx - r * 0.95f, icy - r * 0.72f), new PointF(icx + r * 0.02f, icy), new PointF(icx - r * 0.95f, icy + r * 0.72f) });
                        g.FillPolygon(br, new[] { new PointF(icx - r * 0.02f, icy - r * 0.72f), new PointF(icx + r * 0.95f, icy), new PointF(icx - r * 0.02f, icy + r * 0.72f) });
                    }
                    else if (mod == "NC")
                    {
                        // Musical beamed eighth notes
                        g.DrawLine(pen, icx - r * 0.45f, icy + r * 0.45f, icx - r * 0.45f, icy - r * 0.65f);
                        g.DrawLine(pen, icx + r * 0.55f, icy + r * 0.25f, icx + r * 0.55f, icy - r * 0.80f);
                        g.DrawLine(pen, icx - r * 0.45f, icy - r * 0.65f, icx + r * 0.55f, icy - r * 0.80f);
                        g.FillEllipse(br, icx - r * 0.82f, icy + r * 0.18f, r * 0.58f, r * 0.48f);
                        g.FillEllipse(br, icx + r * 0.18f, icy - r * 0.02f, r * 0.58f, r * 0.48f);
                    }
                    else if (mod == "HD")
                    {
                        // Eye with slash (Hidden)
                        using (var eye = new GraphicsPath())
                        {
                            eye.AddBezier(icx - r * 0.95f, icy, icx - r * 0.4f, icy - r * 0.72f, icx + r * 0.4f, icy - r * 0.72f, icx + r * 0.95f, icy);
                            eye.AddBezier(icx + r * 0.95f, icy, icx + r * 0.4f, icy + r * 0.72f, icx - r * 0.4f, icy + r * 0.72f, icx - r * 0.95f, icy);
                            g.DrawPath(pen, eye);
                        }
                        g.FillEllipse(br, icx - r * 0.25f, icy - r * 0.25f, r * 0.5f, r * 0.5f);
                        g.DrawLine(pen, icx - r * 0.75f, icy + r * 0.72f, icx + r * 0.75f, icy - r * 0.72f);
                    }
                    else if (mod == "HR")
                    {
                        // Twin bold rock-horns / upward spikes (Hard Rock!)
                        g.DrawLines(pen, new[] {
                            new PointF(icx - r * 0.72f, icy + r * 0.45f),
                            new PointF(icx - r * 0.72f, icy - r * 0.78f),
                            new PointF(icx - r * 0.18f, icy - r * 0.12f),
                            new PointF(icx + r * 0.18f, icy - r * 0.12f),
                            new PointF(icx + r * 0.72f, icy - r * 0.78f),
                            new PointF(icx + r * 0.72f, icy + r * 0.45f),
                        });
                        g.DrawLine(pen, icx - r * 0.58f, icy + r * 0.65f, icx + r * 0.58f, icy + r * 0.65f);
                    }
                    else if (mod == "FL")
                    {
                        // Flashlight beam cone + handle
                        g.FillPolygon(br, new[] { new PointF(icx - r * 0.15f, icy - r * 0.15f), new PointF(icx + r * 0.85f, icy - r * 0.85f), new PointF(icx + r * 0.85f, icy + r * 0.20f) });
                        g.DrawLine(pen, icx - r * 0.72f, icy + r * 0.72f, icx + r * 0.05f, icy - r * 0.05f);
                    }
                    else if (mod == "EZ")
                    {
                        // Soft stylized leaf / easy check
                        g.DrawLines(pen, new[] { new PointF(icx - r * 0.72f, icy + r * 0.05f), new PointF(icx - r * 0.15f, icy + r * 0.62f), new PointF(icx + r * 0.78f, icy - r * 0.52f) });
                    }
                    else if (mod == "HT")
                    {
                        // Rewind / slow <<
                        g.FillPolygon(br, new[] { new PointF(icx + r * 0.95f, icy - r * 0.72f), new PointF(icx - r * 0.02f, icy), new PointF(icx + r * 0.95f, icy + r * 0.72f) });
                        g.FillPolygon(br, new[] { new PointF(icx + r * 0.02f, icy - r * 0.72f), new PointF(icx - r * 0.95f, icy), new PointF(icx + r * 0.02f, icy + r * 0.72f) });
                    }
                    else if (mod == "NF")
                    {
                        // Protective shield
                        var sh = new[] { new PointF(icx, icy - r * 0.85f), new PointF(icx + r * 0.75f, icy - r * 0.45f), new PointF(icx + r * 0.55f, icy + r * 0.40f), new PointF(icx, icy + r * 0.88f), new PointF(icx - r * 0.55f, icy + r * 0.40f), new PointF(icx - r * 0.75f, icy - r * 0.45f) };
                        g.DrawPolygon(pen, sh);
                    }
                    else if (mod == "SD" || mod == "PF")
                    {
                        // Sharp diamond star
                        using (var sp = StarPath(icx, icy, r * 0.95f, r * 0.42f)) g.FillPath(br, sp);
                    }
                    else
                    {
                        // Clean circular orbit for SO / other mods
                        g.DrawArc(pen, icx - r * 0.72f, icy - r * 0.72f, r * 1.44f, r * 1.44f, 30, 290);
                    }
                }
            }
        }

        // Load and trim transparent margins from a skin ranking sprite; reject abnormal vertical towers (e.g. X/S/S/A/B/C/D strips!)
        public static Bitmap LoadCleanGradeSprite(string primaryPath, string fallbackPath)
        {
            string[] candidates = { primaryPath, fallbackPath };
            for (int c = 0; c < candidates.Length; c++)
            {
                string p = candidates[c];
                if (string.IsNullOrWhiteSpace(p) || !File.Exists(p)) continue;
                try
                {
                    using (var raw = new Bitmap(p))
                    {
                        int rw = raw.Width, rh = raw.Height;
                        if (rw < 4 || rh < 4) continue;
                        int minX = rw, minY = rh, maxX = -1, maxY = -1;
                        int step = Math.Max(1, Math.Min(rw, rh) / 240);
                        for (int y = 0; y < rh; y += step)
                        {
                            for (int x = 0; x < rw; x += step)
                            {
                                if (raw.GetPixel(x, y).A > 18)
                                {
                                    if (x < minX) minX = x;
                                    if (x > maxX) maxX = x;
                                    if (y < minY) minY = y;
                                    if (y > maxY) maxY = y;
                                }
                            }
                        }
                        if (maxX <= minX || maxY <= minY) continue;
                        int tw = Math.Min(rw - minX, maxX - minX + step + 2);
                        int th = Math.Min(rh - minY, maxY - minY + step + 2);
                        float aspect = (float)th / Math.Max(1, tw);
                        // Reject vertical ranking-tower strips (e.g. WhiteCat/Aristia X/S/S/A/B/C/D stacked in 1 image!)
                        if (c == 0 && (aspect > 2.15f || aspect < 0.42f)) continue;

                        var cropped = new Bitmap(tw, th, PixelFormat.Format32bppPArgb);
                        using (var cg = Graphics.FromImage(cropped))
                        {
                            cg.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            cg.DrawImage(raw, new Rectangle(0, 0, tw, th), new Rectangle(minX, minY, tw, th), GraphicsUnit.Pixel);
                        }
                        return cropped;
                    }
                }
                catch { }
            }
            return null;
        }

        public static void DrawCountryFlag(Graphics g, string code, RectangleF r)
        {
            string cc = (code ?? "").ToUpperInvariant();
            using (var clip = RoundedRect(r, 2.5f))
            {
                var old = g.Clip;
                g.SetClip(clip, CombineMode.Intersect);
                if (cc == "RU")
                {
                    float h3 = r.Height / 3f;
                    using (var b1 = new SolidBrush(Color.FromArgb(255, 245, 247, 250)))
                    using (var b2 = new SolidBrush(Color.FromArgb(255, 28, 78, 178)))
                    using (var b3 = new SolidBrush(Color.FromArgb(255, 214, 48, 44)))
                    {
                        g.FillRectangle(b1, r.X, r.Y, r.Width, h3 + 0.5f);
                        g.FillRectangle(b2, r.X, r.Y + h3, r.Width, h3 + 0.5f);
                        g.FillRectangle(b3, r.X, r.Y + h3 * 2, r.Width, h3 + 0.5f);
                    }
                }
                else if (cc == "UA")
                {
                    using (var b1 = new SolidBrush(Color.FromArgb(255, 24, 114, 214)))
                    using (var b2 = new SolidBrush(Color.FromArgb(255, 244, 210, 40)))
                    {
                        g.FillRectangle(b1, r.X, r.Y, r.Width, r.Height * 0.5f);
                        g.FillRectangle(b2, r.X, r.Y + r.Height * 0.5f, r.Width, r.Height * 0.5f);
                    }
                }
                else if (cc == "DE")
                {
                    float h3 = r.Height / 3f;
                    using (var b1 = new SolidBrush(Color.FromArgb(255, 22, 22, 24)))
                    using (var b2 = new SolidBrush(Color.FromArgb(255, 214, 34, 34)))
                    using (var b3 = new SolidBrush(Color.FromArgb(255, 248, 206, 40)))
                    {
                        g.FillRectangle(b1, r.X, r.Y, r.Width, h3 + 0.5f);
                        g.FillRectangle(b2, r.X, r.Y + h3, r.Width, h3 + 0.5f);
                        g.FillRectangle(b3, r.X, r.Y + h3 * 2, r.Width, h3 + 0.5f);
                    }
                }
                else if (cc == "PL")
                {
                    using (var b1 = new SolidBrush(Color.FromArgb(255, 245, 247, 250)))
                    using (var b2 = new SolidBrush(Color.FromArgb(255, 216, 42, 62)))
                    {
                        g.FillRectangle(b1, r.X, r.Y, r.Width, r.Height * 0.5f);
                        g.FillRectangle(b2, r.X, r.Y + r.Height * 0.5f, r.Width, r.Height * 0.5f);
                    }
                }
                else if (cc == "FR")
                {
                    float w3 = r.Width / 3f;
                    using (var b1 = new SolidBrush(Color.FromArgb(255, 22, 68, 168)))
                    using (var b2 = new SolidBrush(Color.FromArgb(255, 245, 247, 250)))
                    using (var b3 = new SolidBrush(Color.FromArgb(255, 214, 48, 52)))
                    {
                        g.FillRectangle(b1, r.X, r.Y, w3 + 0.5f, r.Height);
                        g.FillRectangle(b2, r.X + w3, r.Y, w3 + 0.5f, r.Height);
                        g.FillRectangle(b3, r.X + w3 * 2, r.Y, w3 + 0.5f, r.Height);
                    }
                }
                else if (cc == "JP")
                {
                    using (var bg = new SolidBrush(Color.FromArgb(255, 245, 247, 250)))
                    using (var dot = new SolidBrush(Color.FromArgb(255, 198, 28, 48)))
                    {
                        g.FillRectangle(bg, r);
                        float d = r.Height * 0.58f;
                        g.FillEllipse(dot, r.X + (r.Width - d) * 0.5f, r.Y + (r.Height - d) * 0.5f, d, d);
                    }
                }
                else if (cc == "US")
                {
                    using (var bg = new SolidBrush(Color.FromArgb(255, 245, 247, 250)))
                    using (var red = new SolidBrush(Color.FromArgb(255, 198, 36, 48)))
                    using (var blu = new SolidBrush(Color.FromArgb(255, 28, 58, 134)))
                    {
                        g.FillRectangle(bg, r);
                        for (int i = 0; i < 7; i += 2)
                            g.FillRectangle(red, r.X, r.Y + i * (r.Height / 7f), r.Width, r.Height / 7f);
                        g.FillRectangle(blu, r.X, r.Y, r.Width * 0.45f, r.Height * 0.55f);
                    }
                }
                else if (cc == "BY")
                {
                    using (var red = new SolidBrush(Color.FromArgb(255, 206, 42, 48)))
                    using (var grn = new SolidBrush(Color.FromArgb(255, 52, 148, 76)))
                    using (var wh = new SolidBrush(Color.FromArgb(255, 240, 242, 246)))
                    {
                        g.FillRectangle(red, r.X, r.Y, r.Width, r.Height * 0.67f);
                        g.FillRectangle(grn, r.X, r.Y + r.Height * 0.67f, r.Width, r.Height * 0.33f);
                        g.FillRectangle(wh, r.X, r.Y, r.Width * 0.14f, r.Height);
                    }
                }
                else if (cc == "KZ")
                {
                    using (var sky = new SolidBrush(Color.FromArgb(255, 36, 174, 214)))
                    using (var sun = new SolidBrush(Color.FromArgb(255, 248, 204, 48)))
                    {
                        g.FillRectangle(sky, r);
                        float d = r.Height * 0.46f;
                        g.FillEllipse(sun, r.X + (r.Width - d) * 0.5f, r.Y + (r.Height - d) * 0.5f, d, d);
                    }
                }
                else
                {
                    using (var bg = new SolidBrush(Color.FromArgb(255, 76, 86, 108)))
                        g.FillRectangle(bg, r);
                }
                g.Clip = old;
                using (var pen = new Pen(Color.FromArgb(80, 0, 0, 0), 0.8f))
                    g.DrawPath(pen, clip);
            }
        }
    }

    // 4x Supersampled Static-TTF Text Cache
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
        private readonly Dictionary<string, float> _digitAdvCache = new Dictionary<string, float>();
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
            if (_cache.Count > 2200) ClearOldest();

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

        public float GetTabularDigitAdvance(FontWeight w, float pxSize, Color color, int shadowAlpha = 145)
        {
            int szQ = (int)Math.Round(pxSize * 4f);
            string k = string.Concat((int)w, "|", szQ);
            float adv;
            if (_digitAdvCache.TryGetValue(k, out adv)) return adv;
            float maxW = 0f;
            for (int d = 0; d <= 9; d++)
            {
                if (d == 1) continue;
                float mw = MeasureWidth(d.ToString(CultureInfo.InvariantCulture), w, pxSize, color, shadowAlpha);
                if (mw > maxW) maxW = mw;
            }
            adv = maxW + pxSize * 0.055f;
            _digitAdvCache[k] = adv;
            return adv;
        }

        public float GetDigitAdvance(int digit, FontWeight w, float pxSize, Color color, int shadowAlpha = 145)
        {
            float baseAdv = GetTabularDigitAdvance(w, pxSize, color, shadowAlpha);
            if (digit == 1)
            {
                float w1 = MeasureWidth("1", w, pxSize, color, shadowAlpha);
                return Math.Max(w1 + pxSize * 0.11f, baseAdv * 0.72f);
            }
            return baseAdv;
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

    // Authentic cpol / odometer.js Per-Digit Vertical Rolling Drum!
    // Each digit slot (ones, tens, hundreds...) rolls smoothly inside a tightly clipped window
    // with fixed tabular width (ZERO horizontal jitter!) and cubic ease-out.
    internal sealed class OdometerNumber
    {
        private sealed class Slot
        {
            public int[] Ribbon;
            public double Progress;
            public double Dur;
            public int Dir; // +1 = rolls up (value increased), -1 = rolls down (value decreased)

            public Slot(int d)
            {
                Ribbon = new[] { d };
                Progress = 1.0;
                Dur = 0.2;
                Dir = 1;
            }

            public int VisualDigit()
            {
                if (Ribbon == null || Ribbon.Length == 0) return 0;
                if (Progress >= 1.0 || Ribbon.Length == 1) return Ribbon[Ribbon.Length - 1];
                double e = EaseOut(Progress);
                int idx = (int)Math.Round(e * (Ribbon.Length - 1));
                return Ribbon[Math.Max(0, Math.Min(Ribbon.Length - 1, idx))];
            }

            public void RollTo(int nextDigit, int dir, double durSec)
            {
                int curTarget = Ribbon[Ribbon.Length - 1];
                if (curTarget == nextDigit) return;
                int startD = VisualDigit();
                if (startD == nextDigit)
                {
                    Ribbon = new[] { nextDigit };
                    Progress = 1.0;
                    return;
                }

                int d = dir >= 0 ? 1 : -1;
                int steps = d > 0 ? ((nextDigit - startD + 10) % 10) : ((startD - nextDigit + 10) % 10);
                if (steps <= 0) steps = 1;

                // Cap intermediate frames to max 3 digits so huge score jumps roll briskly & legibly
                if (steps <= 3)
                {
                    var r = new int[steps + 1];
                    for (int i = 0; i <= steps; i++)
                        r[i] = (startD + d * i + 100) % 10;
                    Ribbon = r;
                }
                else
                {
                    int mid1 = (startD + d * (steps / 3) + 100) % 10;
                    int mid2 = (startD + d * ((steps * 2) / 3) + 100) % 10;
                    Ribbon = new[] { startD, mid1, mid2, nextDigit };
                }
                Dir = d;
                Dur = durSec;
                Progress = 0.0;
            }

            public void Step(double dtSec)
            {
                if (Progress < 1.0)
                {
                    Progress += dtSec / Math.Max(0.05, Dur);
                    if (Progress > 1.0) Progress = 1.0;
                }
            }
        }

        private static readonly string[] DigitStrings = { "0", "1", "2", "3", "4", "5", "6", "7", "8", "9" };
        private readonly Dictionary<int, Slot> _slots = new Dictionary<int, Slot>(); // place 0 = rightmost
        private readonly int _decimals;
        private readonly bool _spaceGroups;
        private readonly double _rollDurSec;
        private long _lastScaled = long.MinValue;
        private int _placeCount = 1;

        public OdometerNumber(int decimals = 0, bool spaceGroups = false, double rollDurSec = 0.21)
        {
            _decimals = decimals;
            _spaceGroups = spaceGroups;
            _rollDurSec = rollDurSec;
        }

        private static double EaseOut(double t)
        {
            double u = 1.0 - Math.Max(0.0, Math.Min(1.0, t));
            return 1.0 - u * u * u;
        }

        public void Update(double value, double dtSec, bool snap = false)
        {
            double mult = Math.Pow(10, _decimals);
            long scaled = Math.Max(0L, (long)Math.Round(value * mult));
            int minPlaces = _decimals + 1;

            // Decompose right-to-left
            var digits = new List<int>();
            long tmp = scaled;
            do
            {
                digits.Add((int)(tmp % 10));
                tmp /= 10;
            } while (tmp > 0 || digits.Count < minPlaces);

            _placeCount = digits.Count;
            bool first = (_lastScaled == long.MinValue) || snap;
            int dir = (!first && scaled < _lastScaled) ? -1 : 1;
            _lastScaled = scaled;

            for (int p = 0; p < digits.Count; p++)
            {
                Slot slot;
                if (!_slots.TryGetValue(p, out slot) || first)
                {
                    _slots[p] = new Slot(digits[p]);
                }
                else
                {
                    slot.RollTo(digits[p], dir, _rollDurSec);
                }
            }

            if (!first)
            {
                foreach (var kv in _slots) kv.Value.Step(dtSec);
            }
        }

        private float SlotWidth(Slot slot, SmoothTextCache tc, FontWeight w, float pxSize, Color color, int shadowAlpha)
        {
            if (slot == null || slot.Ribbon == null || slot.Ribbon.Length == 0)
                return tc.GetTabularDigitAdvance(w, pxSize, color, shadowAlpha);
            if (slot.Progress >= 0.999 || slot.Ribbon.Length <= 1)
                return tc.GetDigitAdvance(slot.Ribbon[slot.Ribbon.Length - 1], w, pxSize, color, shadowAlpha);
            double e = EaseOut(slot.Progress);
            double fIdx = e * (slot.Ribbon.Length - 1);
            int i0 = Math.Max(0, Math.Min(slot.Ribbon.Length - 1, (int)Math.Floor(fIdx)));
            int i1 = Math.Min(slot.Ribbon.Length - 1, i0 + 1);
            float frac = (float)(fIdx - i0);
            float w0 = tc.GetDigitAdvance(slot.Ribbon[i0], w, pxSize, color, shadowAlpha);
            float w1 = tc.GetDigitAdvance(slot.Ribbon[i1], w, pxSize, color, shadowAlpha);
            return w0 + (w1 - w0) * frac;
        }

        public float Measure(SmoothTextCache tc, FontWeight w, float pxSize, Color color, int shadowAlpha, string prefix = "", string suffix = "")
        {
            float total = 0f;
            if (!string.IsNullOrEmpty(prefix)) total += tc.MeasureWidth(prefix, w, pxSize, color, shadowAlpha) + pxSize * 0.14f;
            for (int p = _placeCount - 1; p >= 0; p--)
            {
                Slot slot;
                _slots.TryGetValue(p, out slot);
                total += SlotWidth(slot, tc, w, pxSize, color, shadowAlpha);
                if (_decimals > 0 && p == _decimals)
                    total += pxSize * 0.25f;
                else if (_spaceGroups && p > _decimals && ((p - _decimals) % 3 == 0))
                    total += pxSize * 0.25f;
            }
            if (!string.IsNullOrEmpty(suffix))
                total += tc.MeasureWidth(suffix, w, pxSize, color, shadowAlpha) + pxSize * 0.06f;
            return total;
        }

        // align: -1 = left, 0 = center, +1 = right
        public float Draw(Graphics g, SmoothTextCache tc, FontWeight w, float pxSize, float anchorX, float centerY, int align, Color color, int shadowAlpha = 155, string prefix = "", string suffix = "")
        {
            if (color.A < 4) return 0f;
            float totalW = Measure(tc, w, pxSize, color, shadowAlpha, prefix, suffix);
            float x = align < 0 ? anchorX : (align > 0 ? anchorX - totalW : anchorX - totalW * 0.5f);

            if (!string.IsNullOrEmpty(prefix))
            {
                float pw = tc.Draw(g, prefix, w, pxSize, x, centerY, -1, color, shadowAlpha);
                x += pw + pxSize * 0.14f;
            }

            float clipH = pxSize * 0.96f;
            float stepH = pxSize * 1.10f;
            float padX = pxSize * 0.22f;

            for (int p = _placeCount - 1; p >= 0; p--)
            {
                Slot slot;
                if (!_slots.TryGetValue(p, out slot)) slot = new Slot(0);
                float digitW = SlotWidth(slot, tc, w, pxSize, color, shadowAlpha);
                float cx = x + digitW * 0.5f;

                if (slot.Progress >= 0.999 || slot.Ribbon.Length <= 1)
                {
                    int d = slot.Ribbon[slot.Ribbon.Length - 1];
                    tc.Draw(g, DigitStrings[d], w, pxSize, cx, centerY, 0, color, shadowAlpha);
                }
                else
                {
                    double e = EaseOut(slot.Progress);
                    double fIdx = e * (slot.Ribbon.Length - 1);
                    int i0 = Math.Max(0, Math.Min(slot.Ribbon.Length - 1, (int)Math.Floor(fIdx)));
                    int i1 = Math.Min(slot.Ribbon.Length - 1, i0 + 1);
                    float frac = (float)(fIdx - i0);

                    var oldClip = g.Clip;
                    g.SetClip(new RectangleF(x - padX, centerY - clipH * 0.5f, digitW + padX * 2f, clipH), CombineMode.Intersect);

                    int a0 = (int)Math.Round(color.A * (1f - frac * 0.35f));
                    int a1 = (int)Math.Round(color.A * (0.65f + frac * 0.35f));
                    float y0 = centerY - slot.Dir * frac * stepH;
                    float y1 = centerY + slot.Dir * (1f - frac) * stepH;

                    if (a0 > 6)
                        tc.Draw(g, DigitStrings[slot.Ribbon[i0]], w, pxSize, cx, y0, 0, Color.FromArgb(a0, color.R, color.G, color.B), shadowAlpha);
                    if (i1 != i0 && a1 > 6)
                        tc.Draw(g, DigitStrings[slot.Ribbon[i1]], w, pxSize, cx, y1, 0, Color.FromArgb(a1, color.R, color.G, color.B), shadowAlpha);

                    g.Clip = oldClip;
                }

                x += digitW;
                if (_decimals > 0 && p == _decimals)
                {
                    float dotW = pxSize * 0.25f;
                    tc.Draw(g, ".", w, pxSize, x + dotW * 0.5f, centerY, 0, color, shadowAlpha);
                    x += dotW;
                }
                else if (_spaceGroups && p > _decimals && ((p - _decimals) % 3 == 0))
                {
                    x += pxSize * 0.25f;
                }
            }

            if (!string.IsNullOrEmpty(suffix))
            {
                x += pxSize * 0.06f;
                tc.Draw(g, suffix, w, pxSize, x, centerY, -1, color, shadowAlpha);
            }
            return totalW;
        }
    }

    internal sealed class MinimalGhostRenderer : IDisposable
    {
        private sealed class LbAnimState
        {
            public float Y;
            public float Alpha;
            public bool Init;
        }

        private readonly OverlayConfig _c;
        private readonly int _w;
        private readonly int _h;
        private readonly float _s;

        private readonly Bitmap _canvas;
        private readonly byte[] _rowBuf;
        private readonly float _scoreSlotW;
        private readonly float _accSlotW;

        private readonly SmoothTextCache _tc;
        private readonly Bitmap _skinBorderBmp;
        private readonly Bitmap _strainLit;
        private readonly Bitmap _strainDim;
        private readonly RectangleF _strainPlotRect;
        private readonly Bitmap _resultsBaked;
        private readonly double _keyCountStartMs;

        // Pre-baked 2-slide cpol Intro Cards (zero per-frame overhead!)
        private readonly Bitmap _introSlide1Head;
        private readonly Bitmap _introSlide1Body;
        private readonly Bitmap _introSlide2Head;
        private readonly Bitmap _introSlide2Body;
        private readonly Bitmap _introSlide2Foot;

        // Pre-cached square rounded avatars for leaderboard rows
        private readonly Dictionary<string, Bitmap> _lbAvatars = new Dictionary<string, Bitmap>();
        private readonly Bitmap _playerLbAvatar;
        private readonly Dictionary<string, LbAnimState> _lbAnim = new Dictionary<string, LbAnimState>();

        // Authentic cpol vertical rolling Odometer counters!
        private readonly OdometerNumber _odoScore = new OdometerNumber(0, true, 0.16);
        private readonly OdometerNumber _odoAcc   = new OdometerNumber(2, false, 0.19);
        private readonly OdometerNumber _odoCombo = new OdometerNumber(0, false, 0.14);
        private readonly OdometerNumber _odoUr    = new OdometerNumber(0, false, 0.22);
        private readonly OdometerNumber _odoPp    = new OdometerNumber(0, false, 0.21);
        private readonly OdometerNumber _odoFcPp  = new OdometerNumber(0, false, 0.21);

        private bool _hasState = false;
        private double _dispHp = 1.0;
        private double _dispScore = 0.0;
        private double _dispPp = 0.0;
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

            _tc = new SmoothTextCache(cfg.fontsDir);
            _keyCountStartMs = Math.Max(0.0, _c.mapStart - 250.0);

            // Lock stationary fixed horizontal slots for Top Bar Score & Acc so Acc NEVER shakes!
            int maxScoreRef = _c.finalTotalScore;
            if (_c.hitResults != null && _c.hitResults.Length > 0)
                maxScoreRef = Math.Max(maxScoreRef, _c.hitResults[_c.hitResults.Length - 1].score);
            string refScoreStr = DrawUtil.FormatScore(Math.Max(999999, maxScoreRef));
            _scoreSlotW = Math.Max(96f * _s, _tc.MeasureWidth(refScoreStr.Replace('1', '8'), FontWeight.Bold, 23f * _s, Color.White, 155) + 12f * _s);
            _accSlotW = Math.Max(78f * _s, _tc.MeasureWidth("100.00%", FontWeight.Medium, 19.5f * _s, Color.White, 145) + 8f * _s);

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

            // Left column unified horizontal bounds (18..312 = 294px, flush with Leaderboard right edge!)
            // Vertically anchored right above the mid-left Leaderboard!
            float lbTopY = _h * 0.40f;
            float hitBaseY = lbTopY - 54f * _s;
            float strainBottom = (_c.showHitCounter ? hitBaseY : lbTopY) - 34f * _s;
            _strainPlotRect = new RectangleF(18f * _s, strainBottom - 84f * _s, 294f * _s, 84f * _s);
            if (_c.showStrainGraph && _c.aimStrains != null && _c.aimStrains.Length > 1)
            {
                _strainLit = BakeStrainBitmap((int)Math.Ceiling(_strainPlotRect.Width), (int)Math.Ceiling(_strainPlotRect.Height), true);
                _strainDim = BakeStrainBitmap((int)Math.Ceiling(_strainPlotRect.Width), (int)Math.Ceiling(_strainPlotRect.Height), false);
            }

            // Pre-cache rounded leaderboard avatars (42x42 scaled)
            int avSz = Math.Max(18, (int)Math.Round(42f * _s));
            float avRad = 7f * _s;
            if (!string.IsNullOrWhiteSpace(_c.playerAvatarPath))
                _playerLbAvatar = DrawUtil.LoadRoundedSquareAvatar(_c.playerAvatarPath, avSz, avRad);
            if (_c.localRecords != null)
            {
                for (int i = 0; i < _c.localRecords.Length; i++)
                {
                    var r = _c.localRecords[i];
                    if (r != null && !string.IsNullOrWhiteSpace(r.avatarPath) && !_lbAvatars.ContainsKey(r.avatarPath))
                    {
                        var bmp = DrawUtil.LoadRoundedSquareAvatar(r.avatarPath, avSz, avRad);
                        if (bmp != null) _lbAvatars[r.avatarPath] = bmp;
                    }
                }
            }

            if (_c.showIntroCard)
            {
                BakeIntroCards(out _introSlide1Head, out _introSlide1Body, out _introSlide2Head, out _introSlide2Body, out _introSlide2Foot);
            }

            if (_c.showResultsScreen)
            {
                _resultsBaked = BakeMinimalResultsScreen();
            }
        }

        // ============================================================
        // PRE-BAKED 2-SLIDE CPOL INTRO CARDS (Player Profile + Beatmap!)
        // ============================================================
        private void BakeIntroCards(out Bitmap s1Head, out Bitmap s1Body, out Bitmap s2Head, out Bitmap s2Body, out Bitmap s2Foot)
        {
            int cw = (int)Math.Round(900f * _s);
            int hh = (int)Math.Round(126f * _s);
            int bh = (int)Math.Round(368f * _s);
            float radH = 16f * _s;
            float radB = 14f * _s;

            var p = _c.introPlayer ?? new IntroPlayerInfo { username = _c.playerName ?? "Player" };
            var b = _c.introBeatmap ?? new IntroBeatmapInfo { title = _c.mapTitle ?? "", version = _c.mapVersion ?? "", creator = _c.mapCreator ?? "" };

            // --- SLIDE 1 HEADER: Frosted Player Banner ---
            s1Head = DrawUtil.LoadCoverBlurred(p.coverPath, cw, hh, radH,
                Color.FromArgb(148, 92, 98, 110), Color.FromArgb(182, 58, 63, 74));
            using (var g = Graphics.FromImage(s1Head))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;

                int avSz = (int)Math.Round(92f * _s);
                float avX = 20f * _s, avY = (hh - avSz) * 0.5f;
                using (var sh = DrawUtil.RoundedRect(new RectangleF(avX, avY + 3f * _s, avSz, avSz), 14f * _s))
                using (var shBr = new SolidBrush(Color.FromArgb(115, 0, 0, 0)))
                    g.FillPath(shBr, sh);

                using (var av = DrawUtil.LoadRoundedSquareAvatar(p.avatarPath, avSz, 14f * _s))
                {
                    if (av != null) g.DrawImage(av, avX, avY, avSz, avSz);
                    else
                    {
                        using (var ph = DrawUtil.RoundedRect(new RectangleF(avX, avY, avSz, avSz), 14f * _s))
                        using (var phBr = new SolidBrush(Color.FromArgb(220, 40, 44, 54)))
                            g.FillPath(phBr, ph);
                        string ini = string.IsNullOrEmpty(p.username) ? "?" : p.username.Substring(0, 1).ToUpperInvariant();
                        _tc.Draw(g, ini, FontWeight.Bold, 36f * _s, avX + avSz * 0.5f, avY + avSz * 0.5f, 0, Color.White, 100);
                    }
                }

                float tx = avX + avSz + 22f * _s;
                string uname = string.IsNullOrEmpty(p.username) ? (_c.playerName ?? "Player") : p.username;
                float uW = _tc.Draw(g, uname, FontWeight.Bold, 34f * _s, tx, 44f * _s, -1, Color.FromArgb(255, 250, 252, 255), 145);

                // Supporter heart pill
                if (p.isSupporter)
                {
                    float hx = tx + uW + 14f * _s;
                    float hy = 31f * _s;
                    using (var pill = DrawUtil.Capsule(new RectangleF(hx, hy, 40f * _s, 24f * _s)))
                    using (var pBr = new SolidBrush(Color.FromArgb(245, 242, 114, 174)))
                        g.FillPath(pBr, pill);
                    DrawHeart(g, hx + 20f * _s, hy + 12.5f * _s, 6.2f * _s, Color.White);
                }

                // Country flag + country name + country rank
                float row2Y = 84f * _s;
                float fx = tx;
                if (!string.IsNullOrEmpty(p.countryCode))
                {
                    DrawUtil.DrawCountryFlag(g, p.countryCode, new RectangleF(fx, row2Y - 10f * _s, 28f * _s, 20f * _s));
                    fx += 38f * _s;
                }
                string cLabel = !string.IsNullOrEmpty(p.countryName) ? p.countryName : "osu!standard";
                if (p.countryRank > 0) cLabel += "   —   #" + DrawUtil.FormatScore(p.countryRank);
                _tc.Draw(g, cLabel, FontWeight.Medium, 18.5f * _s, fx, row2Y, -1, Color.FromArgb(236, 236, 242, 250), 120);

                // Right side: Global Rank + Total PP
                float rx = cw - 26f * _s;
                if (p.globalRank > 0)
                    _tc.Draw(g, "#" + DrawUtil.FormatScore(p.globalRank), FontWeight.Bold, 40f * _s, rx, 44f * _s, 1, Color.FromArgb(255, 252, 253, 255), 155);
                if (p.pp > 0)
                    _tc.Draw(g, DrawUtil.FormatScore(p.pp) + "pp", FontWeight.SemiBold, 23f * _s, rx, 90f * _s, 1, Color.FromArgb(240, 238, 242, 250), 130);
            }

            // --- SLIDE 1 BODY: Playcount Over Time Graph + Hours & Playcount ---
            s1Body = new Bitmap(cw, bh, PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(s1Body))
            using (var card = DrawUtil.RoundedRect(new RectangleF(0, 0, cw - 1, bh - 1), radB))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);

                using (var bg = new LinearGradientBrush(new Rectangle(0, 0, cw, bh),
                    Color.FromArgb(238, 34, 37, 43), Color.FromArgb(242, 42, 46, 54), LinearGradientMode.Vertical))
                    g.FillPath(bg, card);
                using (var rim = new Pen(Color.FromArgb(42, 255, 255, 255), 1f * _s))
                    g.DrawPath(rim, card);

                var mp = p.monthlyPlaycounts;
                float gx = 48f * _s, gy = 74f * _s, gw = cw - 74f * _s, gh = 178f * _s;

                if (mp != null && mp.Length > 2)
                {
                    int peakIdx = 0, peakVal = 1;
                    for (int i = 0; i < mp.Length; i++)
                    {
                        if (mp[i].count > peakVal) { peakVal = mp[i].count; peakIdx = i; }
                    }
                    string peakDateStr = FormatMonthYear(mp[peakIdx].date);

                    _tc.Draw(g, "Playcount over time", FontWeight.Medium, 15.5f * _s, cw - 24f * _s, 26f * _s, 1, Color.FromArgb(190, 206, 212, 224), 60);
                    _tc.Draw(g, "peak: " + DrawUtil.FormatScore(peakVal) + (string.IsNullOrEmpty(peakDateStr) ? "" : " (" + peakDateStr + ")"),
                        FontWeight.Regular, 13.5f * _s, cw - 24f * _s, 46f * _s, 1, Color.FromArgb(145, 190, 198, 212), 50);

                    // Auto nice Y max (round up to nice 1k/2k/5k step)
                    double stepVal = peakVal <= 2000 ? 500 : peakVal <= 5000 ? 1000 : peakVal <= 12000 ? 2000 : 5000;
                    double yMax = Math.Ceiling((peakVal * 1.14) / stepVal) * stepVal;

                    // Horizontal grid + Y labels
                    using (var gridPen = new Pen(Color.FromArgb(26, 255, 255, 255), 1f * _s))
                    {
                        for (double v = stepVal; v <= yMax + 0.1; v += stepVal)
                        {
                            float ly = gy + gh - (float)(v / yMax) * gh;
                            g.DrawLine(gridPen, gx, ly, gx + gw, ly);
                            string yLbl = v >= 1000 ? ((v / 1000.0).ToString("0.#", CultureInfo.InvariantCulture) + "k") : ((int)v).ToString(CultureInfo.InvariantCulture);
                            _tc.Draw(g, yLbl, FontWeight.Regular, 13f * _s, gx - 10f * _s, ly, 1, Color.FromArgb(135, 192, 198, 212), 40);
                        }
                        g.DrawLine(gridPen, gx, gy + gh, gx + gw, gy + gh);

                        // Vertical year markers
                        string lastYear = "";
                        for (int i = 0; i < mp.Length; i++)
                        {
                            string yr = (mp[i].date != null && mp[i].date.Length >= 4) ? mp[i].date.Substring(0, 4) : "";
                            if (yr != lastYear && !string.IsNullOrEmpty(yr))
                            {
                                lastYear = yr;
                                if (i > 2 && i < mp.Length - 2)
                                {
                                    float lx = gx + gw * ((float)i / (mp.Length - 1));
                                    g.DrawLine(gridPen, lx, gy, lx, gy + gh);
                                    _tc.Draw(g, yr, FontWeight.Regular, 13.5f * _s, lx, gy + gh + 18f * _s, 0, Color.FromArgb(145, 196, 202, 216), 40);
                                }
                            }
                        }
                    }

                    // Smooth curve points
                    var pts = new PointF[mp.Length];
                    for (int i = 0; i < mp.Length; i++)
                    {
                        float px = gx + gw * ((float)i / (mp.Length - 1));
                        float py = gy + gh - (float)(mp[i].count / yMax) * gh;
                        pts[i] = new PointF(px, py);
                    }

                    // Horizontal peak line
                    float peakY = pts[peakIdx].Y;
                    using (var pkPen = new Pen(Color.FromArgb(145, 226, 232, 242), 1.2f * _s))
                        g.DrawLine(pkPen, gx, peakY, gx + gw, peakY);

                    using (var curvePen = new Pen(Color.FromArgb(205, 186, 194, 208), 2.3f * _s) { LineJoin = LineJoin.Round })
                        g.DrawCurve(curvePen, pts, 0.32f);

                    // Glowing peak dot
                    float pr = 4.2f * _s;
                    using (var glBr = new SolidBrush(Color.FromArgb(95, 255, 255, 255)))
                    using (var dotBr = new SolidBrush(Color.White))
                    {
                        g.FillEllipse(glBr, pts[peakIdx].X - pr * 2f, peakY - pr * 2f, pr * 4f, pr * 4f);
                        g.FillEllipse(dotBr, pts[peakIdx].X - pr, peakY - pr, pr * 2f, pr * 2f);
                    }
                }
                else
                {
                    _tc.Draw(g, "Offline profile preview", FontWeight.Medium, 16f * _s, cw * 0.5f, gy + gh * 0.5f, 0, Color.FromArgb(135, 190, 198, 212), 40);
                }

                // Bottom-left footer: Hours + Playcount with crisp vector icons
                float fy1 = bh - 62f * _s;
                float fy2 = bh - 30f * _s;
                DrawHourglassIcon(g, 28f * _s, fy1, 13f * _s, Color.FromArgb(220, 228, 234, 244));
                _tc.Draw(g, p.playHours > 0 ? (DrawUtil.FormatScore(p.playHours) + " hours") : "osu!standard",
                    FontWeight.Medium, 19f * _s, 48f * _s, fy1, -1, Color.FromArgb(240, 242, 246, 252), 90);

                DrawPlayTriangle(g, 28f * _s, fy2, 11f * _s, Color.FromArgb(220, 228, 234, 244));
                _tc.Draw(g, p.playCount > 0 ? ("Playcount: " + DrawUtil.FormatScore(p.playCount)) : ("Player: " + (p.username ?? _c.playerName ?? "Player")),
                    FontWeight.Medium, 19f * _s, 48f * _s, fy2, -1, Color.FromArgb(240, 242, 246, 252), 90);
            }

            // --- SLIDE 2 HEADER: Frosted Beatmap Banner ---
            s2Head = DrawUtil.LoadCoverBlurred(b.coverPath, cw, hh, radH,
                Color.FromArgb(148, 86, 92, 106), Color.FromArgb(182, 54, 59, 70));
            using (var g = Graphics.FromImage(s2Head))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;

                float thW = 108f * _s, thH = 78f * _s, thX = 20f * _s, thY = (hh - thH) * 0.5f;
                using (var sh = DrawUtil.RoundedRect(new RectangleF(thX, thY + 3f * _s, thW, thH), 10f * _s))
                using (var shBr = new SolidBrush(Color.FromArgb(115, 0, 0, 0)))
                    g.FillPath(shBr, sh);

                if (!string.IsNullOrWhiteSpace(b.coverPath) && File.Exists(b.coverPath))
                {
                    try
                    {
                        using (var img = new Bitmap(b.coverPath))
                            DrawUtil.DrawRoundedCoverImageAA(g, img, new RectangleF(thX, thY, thW, thH), 10f * _s);
                    }
                    catch { }
                }
                else
                {
                    using (var ph = DrawUtil.RoundedRect(new RectangleF(thX, thY, thW, thH), 10f * _s))
                    using (var phBr = new SolidBrush(Color.FromArgb(220, 38, 42, 52)))
                        g.FillPath(phBr, ph);
                }

                float tx = thX + thW + 22f * _s;
                string fullTitle = string.IsNullOrEmpty(b.version) ? (b.title ?? "") : string.Concat(b.title ?? "", " [", b.version, "]");
                if (fullTitle.Length > 42) fullTitle = fullTitle.Substring(0, 40) + "…";
                _tc.Draw(g, fullTitle, FontWeight.Bold, 27f * _s, tx, 46f * _s, -1, Color.FromArgb(255, 252, 253, 255), 145);

                string artistLine = string.IsNullOrEmpty(b.artist) ? "" : ("by " + b.artist);
                if (artistLine.Length > 48) artistLine = artistLine.Substring(0, 46) + "…";
                _tc.Draw(g, artistLine, FontWeight.SemiBold, 18.5f * _s, tx, 82f * _s, -1, Color.FromArgb(234, 234, 240, 248), 120);

                // Ranked / Loved / Qualified / Graveyard status vector icon on right
                DrawBeatmapStatusIcon(g, b.status, cw - 54f * _s, hh * 0.5f, 20f * _s);
            }

            // --- SLIDE 2 BODY: Modded AR/OD/CS/HP Stat Bars + Curve + Favs/Plays/Mapper ---
            s2Body = new Bitmap(cw, bh, PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(s2Body))
            using (var card = DrawUtil.RoundedRect(new RectangleF(0, 0, cw - 1, bh - 1), radB))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);

                using (var bg = new LinearGradientBrush(new Rectangle(0, 0, cw, bh),
                    Color.FromArgb(238, 34, 37, 43), Color.FromArgb(242, 42, 46, 54), LinearGradientMode.Vertical))
                    g.FillPath(bg, card);
                using (var rim = new Pen(Color.FromArgb(42, 255, 255, 255), 1f * _s))
                    g.DrawPath(rim, card);

                // 2x2 Stat Bars matching intro_3.1.png
                float padX = 22f * _s;
                float barY1 = 22f * _s;
                float barY2 = 58f * _s;
                float barH = 24f * _s;
                float colGap = 24f * _s;
                float colW = (cw - padX * 2f - colGap) * 0.5f;
                float lblW = 36f * _s;

                DrawIntroStatBar(g, padX, barY1, colW, barH, lblW, "AR", b.effAr,
                    ((int)Math.Round(b.arMs > 0 ? b.arMs : 450)) + "ms",
                    Color.FromArgb(255, 118, 228, 114), Color.FromArgb(255, 52, 86, 54), true);

                DrawIntroStatBar(g, padX, barY2, colW, barH, lblW, "OD", b.effOd,
                    (b.odMs > 0 ? b.odMs : 25.0).ToString("0.0", CultureInfo.InvariantCulture) + "ms",
                    Color.FromArgb(255, 174, 112, 246), Color.FromArgb(255, 76, 54, 102), true);

                DrawIntroStatBar(g, padX + colW + colGap, barY1, colW, barH, lblW, "CS", b.cs, "",
                    Color.FromArgb(255, 224, 104, 108), Color.FromArgb(255, 106, 56, 60), false);

                DrawIntroStatBar(g, padX + colW + colGap, barY2, colW, barH, lblW, "HP", b.hp, "",
                    Color.FromArgb(255, 106, 134, 242), Color.FromArgb(255, 58, 70, 118), false);

                // Middle Curve: Use real osu.ppy.sh fail/exit density OR beatmap strain curve!
                float gx = 48f * _s, gy = 122f * _s, gw = cw - 74f * _s, gh = 148f * _s;
                double[] curveSrc = null;
                string curveCaption = "Map difficulty curve";
                if (b.failCurve != null && b.failCurve.Length > 10)
                {
                    double sumF = 0;
                    for (int i = 0; i < b.failCurve.Length; i++) sumF += b.failCurve[i];
                    if (sumF > 25)
                    {
                        curveSrc = b.failCurve;
                        curveCaption = "Fails & exits across beatmap";
                    }
                }
                if (curveSrc == null && _c.aimStrains != null && _c.aimStrains.Length > 4)
                {
                    curveSrc = new double[_c.aimStrains.Length];
                    for (int i = 0; i < _c.aimStrains.Length; i++)
                        curveSrc[i] = _c.aimStrains[i] + _c.speedStrains[i] + _c.readingStrains[i];
                }

                _tc.Draw(g, curveCaption, FontWeight.Regular, 14f * _s, cw - 24f * _s, 102f * _s, 1, Color.FromArgb(165, 198, 206, 220), 50);

                if (curveSrc != null && curveSrc.Length > 2)
                {
                    // Smooth 3-tap average so curve is silky like cpol's chart
                    int n = curveSrc.Length;
                    var sm = new double[n];
                    double mx = 0.0001;
                    for (int i = 0; i < n; i++)
                    {
                        double v = curveSrc[i];
                        if (i > 0 && i < n - 1) v = (curveSrc[i - 1] + curveSrc[i] * 2.0 + curveSrc[i + 1]) * 0.25;
                        sm[i] = v;
                        if (v > mx) mx = v;
                    }

                    using (var gridPen = new Pen(Color.FromArgb(26, 255, 255, 255), 1f * _s))
                    {
                        for (int gi = 0; gi <= 3; gi++)
                        {
                            float ly = gy + gh * (gi / 3f);
                            g.DrawLine(gridPen, gx, ly, gx + gw, ly);
                        }
                        double durSecMap = Math.Max(10.0, (_c.mapEnd - _c.mapStart) / (1000.0 * Math.Max(0.5, _c.clockRate)));
                        for (int ti = 0; ti <= 4; ti++)
                        {
                            float lx = gx + gw * (ti / 4f);
                            g.DrawLine(gridPen, lx, gy, lx, gy + gh);
                            int sec = (int)Math.Round(durSecMap * (ti / 4.0));
                            string tLbl = string.Format(CultureInfo.InvariantCulture, "{0}:{1:00}", sec / 60, sec % 60);
                            _tc.Draw(g, tLbl, FontWeight.Regular, 12.5f * _s, lx, gy + gh + 16f * _s, 0, Color.FromArgb(140, 192, 198, 212), 40);
                        }
                    }

                    var pts = new PointF[n];
                    for (int i = 0; i < n; i++)
                    {
                        pts[i] = new PointF(gx + gw * ((float)i / (n - 1)), gy + gh - (float)(sm[i] / (mx * 1.12)) * gh);
                    }
                    using (var curvePen = new Pen(Color.FromArgb(205, 196, 204, 218), 2.3f * _s) { LineJoin = LineJoin.Round })
                        g.DrawCurve(curvePen, pts, 0.35f);
                }

                // Bottom-left: Favs & Plays
                float fy1 = bh - 56f * _s;
                float fy2 = bh - 26f * _s;
                DrawHeart(g, 28f * _s, fy1, 7f * _s, Color.FromArgb(220, 228, 234, 244));
                _tc.Draw(g, b.favs > 0 ? ("Favs: " + DrawUtil.FormatScore(b.favs)) : "Beatmap",
                    FontWeight.Medium, 18f * _s, 48f * _s, fy1, -1, Color.FromArgb(240, 242, 246, 252), 80);

                DrawPlayTriangle(g, 28f * _s, fy2, 10f * _s, Color.FromArgb(220, 228, 234, 244));
                _tc.Draw(g, b.plays > 0 ? ("Plays: " + DrawUtil.FormatScore(b.plays)) : ("AR " + b.effAr.ToString("0.0", CultureInfo.InvariantCulture) + " · OD " + b.effOd.ToString("0.0", CultureInfo.InvariantCulture)),
                    FontWeight.Medium, 18f * _s, 48f * _s, fy2, -1, Color.FromArgb(240, 242, 246, 252), 80);

                // Bottom-right: Mapper avatar + name
                string mapper = string.IsNullOrEmpty(b.creator) ? (_c.mapCreator ?? "") : b.creator;
                if (!string.IsNullOrEmpty(mapper))
                {
                    int mAvSz = (int)Math.Round(42f * _s);
                    float mNameW = Math.Max(68f * _s, _tc.MeasureWidth(mapper, FontWeight.SemiBold, 18f * _s, Color.White, 80));
                    float mTxtX = cw - 24f * _s - mNameW;
                    float mAvX = mTxtX - mAvSz - 12f * _s;
                    float mAvY = bh - 62f * _s;
                    using (var mav = DrawUtil.LoadRoundedSquareAvatar(b.mapperAvatarPath, mAvSz, 8f * _s))
                    {
                        if (mav != null) g.DrawImage(mav, mAvX, mAvY, mAvSz, mAvSz);
                    }
                    _tc.Draw(g, mapper, FontWeight.SemiBold, 18f * _s, mTxtX, mAvY + 13f * _s, -1, Color.FromArgb(245, 246, 250, 255), 80);
                    _tc.Draw(g, "mapper", FontWeight.Regular, 14f * _s, mTxtX, mAvY + 32f * _s, -1, Color.FromArgb(155, 198, 204, 218), 50);
                }
            }

            // --- SLIDE 2 FOOTER: Golden Star + SR • BPM ---
            int fw = (int)Math.Round(420f * _s);
            int fh = (int)Math.Round(52f * _s);
            s2Foot = new Bitmap(fw, fh, PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(s2Foot))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);

                string txt = string.Concat(_c.stars.ToString("0.00", CultureInfo.InvariantCulture), "  •  ", (b.bpm > 0 ? b.bpm : 180).ToString(CultureInfo.InvariantCulture), "bpm");
                float tw = _tc.MeasureWidth(txt, FontWeight.SemiBold, 27f * _s, Color.White, 150);
                float starW = 28f * _s;
                float startX = (fw - (starW + 10f * _s + tw)) * 0.5f;
                float cy = fh * 0.5f;

                using (var sp = DrawUtil.StarPath(startX + starW * 0.5f, cy, 13.5f * _s, 6.2f * _s))
                using (var sBr = new LinearGradientBrush(new RectangleF(startX, cy - 14f * _s, 28f * _s, 28f * _s),
                    Color.FromArgb(255, 255, 224, 102), Color.FromArgb(255, 232, 168, 52), LinearGradientMode.Vertical))
                    g.FillPath(sBr, sp);

                _tc.Draw(g, txt, FontWeight.SemiBold, 27f * _s, startX + starW + 10f * _s, cy, -1, Color.FromArgb(252, 248, 250, 255), 150);
            }
        }

        // 100% Anti-Aliased stat bar using TextureBrush mask (ZERO jagged GDI+ SetClip edges!)
        private void DrawIntroStatBar(Graphics g, float x, float y, float totalW, float h, float lblW, string lbl, double val, string leftText, Color fillCol, Color trackCol, bool darkLeftText)
        {
            _tc.Draw(g, lbl, FontWeight.Medium, 15f * _s, x + lblW * 0.45f, y + h * 0.5f, 0, Color.FromArgb(228, 232, 238, 248), 60);
            float bx = x + lblW + 4f * _s;
            float bw = totalW - lblW - 4f * _s;
            float ratio = (float)Math.Max(0.05, Math.Min(1.0, val / 10.0));
            bool over10 = val > 10.01;
            int iw = Math.Max(8, (int)Math.Ceiling(bw));
            int ih = Math.Max(8, (int)Math.Ceiling(h));
            float rad = 5f * _s;

            using (var tmp = new Bitmap(iw, ih, PixelFormat.Format32bppPArgb))
            {
                using (var tg = Graphics.FromImage(tmp))
                using (var trBr = new SolidBrush(trackCol))
                using (var fillBr = new SolidBrush(fillCol))
                {
                    tg.FillRectangle(trBr, 0, 0, iw, ih);
                    tg.FillRectangle(fillBr, 0, 0, bw * ratio, ih);
                }
                using (var tb = new TextureBrush(tmp, WrapMode.Clamp))
                using (var track = DrawUtil.RoundedRect(new RectangleF(0.4f, 0.4f, bw - 0.8f, h - 0.8f), rad))
                {
                    var oldT = g.Transform;
                    g.TranslateTransform(bx, y);
                    g.FillPath(tb, track);
                    if (over10)
                    {
                        using (var glowPen = new Pen(Color.FromArgb(200, 255, 164, 82), 1.8f * _s))
                            g.DrawPath(glowPen, track);
                    }
                    g.Transform = oldT;
                }
            }

            if (!string.IsNullOrEmpty(leftText))
            {
                Color ltCol = darkLeftText ? Color.FromArgb(235, 18, 22, 28) : Color.FromArgb(245, 248, 250, 255);
                _tc.Draw(g, leftText, FontWeight.Bold, 14f * _s, bx + 9f * _s, y + h * 0.5f, -1, ltCol, darkLeftText ? 0 : 80);
            }

            string valStr = val.ToString("0.00", CultureInfo.InvariantCulture);
            Color valCol = over10 ? Color.FromArgb(255, 255, 246, 232) : Color.FromArgb(252, 250, 252, 255);
            _tc.Draw(g, valStr, FontWeight.Bold, 14.5f * _s, bx + bw - 8f * _s, y + h * 0.5f, 1, valCol, 200);
        }

        private static string FormatMonthYear(string iso)
        {
            if (string.IsNullOrEmpty(iso) || iso.Length < 7) return "";
            string[] months = { "", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December" };
            int m;
            if (int.TryParse(iso.Substring(5, 2), out m) && m >= 1 && m <= 12)
                return months[m] + " " + iso.Substring(0, 4);
            return iso.Substring(0, 4);
        }

        private static void DrawHeart(Graphics g, float cx, float cy, float r, Color col)
        {
            using (var gp = new GraphicsPath())
            {
                gp.AddBezier(cx, cy + r * 0.9f, cx - r * 1.4f, cy + r * 0.1f, cx - r * 1.2f, cy - r * 1.0f, cx, cy - r * 0.25f);
                gp.AddBezier(cx, cy - r * 0.25f, cx + r * 1.2f, cy - r * 1.0f, cx + r * 1.4f, cy + r * 0.1f, cx, cy + r * 0.9f);
                using (var br = new SolidBrush(col)) g.FillPath(br, gp);
            }
        }

        private static void DrawHourglassIcon(Graphics g, float cx, float cy, float sz, Color col)
        {
            float hw = sz * 0.42f, hh = sz * 0.55f;
            using (var p = new Pen(col, Math.Max(1.3f, sz * 0.12f)) { LineJoin = LineJoin.Round })
            {
                g.DrawLine(p, cx - hw, cy - hh, cx + hw, cy - hh);
                g.DrawLine(p, cx - hw, cy + hh, cx + hw, cy + hh);
                g.DrawLine(p, cx - hw * 0.85f, cy - hh, cx + hw * 0.85f, cy + hh);
                g.DrawLine(p, cx + hw * 0.85f, cy - hh, cx - hw * 0.85f, cy + hh);
            }
        }

        private static void DrawPlayTriangle(Graphics g, float cx, float cy, float sz, Color col)
        {
            var pts = new[] {
                new PointF(cx - sz * 0.4f, cy - sz * 0.52f),
                new PointF(cx + sz * 0.55f, cy),
                new PointF(cx - sz * 0.4f, cy + sz * 0.52f)
            };
            using (var br = new SolidBrush(col)) g.FillPolygon(br, pts);
        }

        private static void DrawBeatmapStatusIcon(Graphics g, string status, float cx, float cy, float r)
        {
            string st = (status ?? "ranked").ToLowerInvariant();
            if (st == "loved")
            {
                DrawHeart(g, cx, cy, r * 0.82f, Color.FromArgb(255, 255, 102, 170));
            }
            else if (st == "ranked" || st == "approved")
            {
                using (var pen = new Pen(Color.FromArgb(255, 128, 220, 255), r * 0.28f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                {
                    g.DrawLines(pen, new[] { new PointF(cx - r * 0.55f, cy - r * 0.05f), new PointF(cx, cy - r * 0.58f), new PointF(cx + r * 0.55f, cy - r * 0.05f) });
                    g.DrawLines(pen, new[] { new PointF(cx - r * 0.55f, cy + r * 0.48f), new PointF(cx, cy - r * 0.05f), new PointF(cx + r * 0.55f, cy + r * 0.48f) });
                }
            }
            else if (st == "qualified")
            {
                using (var pen = new Pen(Color.FromArgb(255, 114, 198, 255), r * 0.28f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                    g.DrawLines(pen, new[] { new PointF(cx - r * 0.52f, cy + r * 0.05f), new PointF(cx - r * 0.12f, cy + r * 0.45f), new PointF(cx + r * 0.58f, cy - r * 0.42f) });
            }
            else
            {
                using (var br = new SolidBrush(Color.FromArgb(190, 170, 178, 192)))
                    g.FillEllipse(br, cx - r * 0.35f, cy - r * 0.35f, r * 0.7f, r * 0.7f);
            }
        }

        private static double EaseOutQuint(double t)
        {
            double u = 1.0 - Math.Max(0.0, Math.Min(1.0, t));
            return 1.0 - u * u * u * u * u;
        }

        // Renders the 4.55s cpol 2-slide Intro with silky quintic entrance + unfolding body + slate curtain wipe!
        private void DrawIntroOverlay(Graphics g, double videoSec)
        {
            double dur = _c.introDurationSec > 1.0 ? _c.introDurationSec : 4.55;
            if (videoSec < 0 || videoSec > dur || _introSlide1Head == null) return;

            // Silky fade-in (0..0.72s) and fade-out (dur-0.58..dur)
            double veilAlpha = 1.0;
            double outFactor = 1.0;
            if (videoSec < 0.72)
            {
                double u = videoSec / 0.72;
                veilAlpha = u * u * (3.0 - 2.0 * u);
            }
            if (videoSec > dur - 0.58)
            {
                double u = Math.Max(0.0, (dur - videoSec) / 0.58);
                outFactor = u * u * (3.0 - 2.0 * u);
                veilAlpha = Math.Min(veilAlpha, outFactor);
            }

            // Dark translucent veil so dimmed gameplay/HUD softly glows underneath
            int veilA = (int)Math.Round(238 * veilAlpha);
            if (veilA > 2)
            {
                using (var vb = new SolidBrush(Color.FromArgb(veilA, 6, 7, 10)))
                    g.FillRectangle(vb, 0, 0, _w, _h);
            }

            int cw = _introSlide1Head.Width;
            int hh = _introSlide1Head.Height;
            int bh = _introSlide1Body.Height;
            float gap = 50f * _s;
            float totalH = hh + gap + bh;

            // Smooth quintic entrance glide + gentle scale for Header (0.08s -> 0.80s)
            double headIn = EaseOutQuint((videoSec - 0.08) / 0.72);
            double headAlpha = Math.Min(1.0, Math.Max(0.0, (videoSec - 0.06) / 0.55)) * outFactor;
            headAlpha = headAlpha * headAlpha * (3.0 - 2.0 * headAlpha);

            float glideY = (float)((1.0 - headIn) * 26.0 * _s) + (float)((1.0 - outFactor) * -14.0 * _s);
            float scale = (float)(0.965 + 0.035 * headIn) * (float)(0.97 + 0.03 * outFactor);

            float baseX = (_w - cw) * 0.5f;
            float headY = (_h - totalH) * 0.5f - 18f * _s + glideY;
            float bodyY = headY + hh + gap;

            // Silky Body unfolding height + opacity ramp (0.20s -> 0.96s)
            double unfold = EaseOutQuint((videoSec - 0.20) / 0.76);
            double bodyAlpha = Math.Min(1.0, Math.Max(0.0, (videoSec - 0.18) / 0.48)) * outFactor;
            bodyAlpha = bodyAlpha * bodyAlpha * (3.0 - 2.0 * bodyAlpha);

            // Curtain wipe transition (2.15s -> 2.68s)
            const double tWipeStart = 2.15;
            const double tWipeMid   = 2.41;
            const double tWipeEnd   = 2.68;

            bool showSlide2 = videoSec >= tWipeMid;
            Bitmap curHead = showSlide2 ? _introSlide2Head : _introSlide1Head;
            Bitmap curBody = showSlide2 ? _introSlide2Body : _introSlide1Body;

            var oldTransform = g.Transform;
            if (Math.Abs(scale - 1.0f) > 0.001f)
            {
                g.TranslateTransform(_w * 0.5f, _h * 0.5f);
                g.ScaleTransform(scale, scale);
                g.TranslateTransform(-_w * 0.5f, -_h * 0.5f);
            }

            // Soft outer drop shadow behind both cards
            int shHead = (int)Math.Round(105 * headAlpha);
            if (shHead > 4)
                DrawSoftShadow(g, new RectangleF(baseX, headY, cw, hh), 16f * _s, shHead);

            int shBody = (int)Math.Round(105 * bodyAlpha);
            if (shBody > 4 && unfold > 0.04)
            {
                float curBh = (float)(bh * unfold);
                if (curBh > 8f)
                    DrawSoftShadow(g, new RectangleF(baseX, bodyY, cw, curBh), 14f * _s, shBody);
            }

            // Draw Header Card
            if (headAlpha > 0.005)
                DrawBitmapAlpha(g, curHead, baseX, headY, headAlpha);

            // Draw Body Card (direct AA draw once unfolded; clip only during initial unfold)
            if (unfold > 0.02 && bodyAlpha > 0.005)
            {
                if (unfold >= 0.995)
                {
                    DrawBitmapAlpha(g, curBody, baseX, bodyY, bodyAlpha);
                }
                else
                {
                    float visH = Math.Max(6f, (float)(bh * unfold));
                    var oldClip = g.Clip;
                    using (var bClip = DrawUtil.RoundedRect(new RectangleF(baseX, bodyY, cw, visH), 14f * _s))
                    {
                        g.SetClip(bClip, CombineMode.Intersect);
                        DrawBitmapAlpha(g, curBody, baseX, bodyY, bodyAlpha);
                    }
                    g.Clip = oldClip;
                }
            }

            // Sleek frosted slate curtain sweep during Slide 1 -> Slide 2 transition!
            if (videoSec >= tWipeStart && videoSec <= tWipeEnd)
            {
                float coverTop = 0f, coverBot = 0f;
                if (videoSec < tWipeMid)
                {
                    double u = (videoSec - tWipeStart) / (tWipeMid - tWipeStart);
                    double e = 1.0 - Math.Pow(1.0 - u, 3);
                    coverTop = 0f;
                    coverBot = (float)e;
                }
                else
                {
                    double u = (videoSec - tWipeMid) / (tWipeEnd - tWipeMid);
                    double e = u * u * (3.0 - 2.0 * u);
                    coverTop = (float)e;
                    coverBot = 1f;
                }
                DrawCurtainWipe(g, new RectangleF(baseX, headY, cw, hh), 16f * _s, coverTop, coverBot, outFactor);
                DrawCurtainWipe(g, new RectangleF(baseX, bodyY, cw, bh), 14f * _s, coverTop, coverBot, outFactor);
            }

            // Slide 2 Golden Star Footer (★ 6.51 • 190bpm)
            if (videoSec >= tWipeMid - 0.06 && _introSlide2Foot != null)
            {
                double fIn = Math.Max(0.0, Math.Min(1.0, (videoSec - (tWipeMid - 0.06)) / 0.34));
                double fAlpha = outFactor * (fIn * fIn * (3.0 - 2.0 * fIn));
                float fx = (_w - _introSlide2Foot.Width) * 0.5f;
                float fy = bodyY + bh + 18f * _s;
                DrawBitmapAlpha(g, _introSlide2Foot, fx, fy, fAlpha);
            }

            g.Transform = oldTransform;
        }

        private void DrawSoftShadow(Graphics g, RectangleF r, float rad, int alpha)
        {
            for (int k = 3; k >= 1; k--)
            {
                float exp = k * 8f * _s;
                int a = alpha / (k + 1);
                using (var p = DrawUtil.RoundedRect(new RectangleF(r.X - exp, r.Y - exp * 0.5f + 6f * _s, r.Width + exp * 2f, r.Height + exp * 2f), rad + exp * 0.5f))
                using (var br = new SolidBrush(Color.FromArgb(a, 0, 0, 0)))
                    g.FillPath(br, p);
            }
        }

        private static void DrawCurtainWipe(Graphics g, RectangleF r, float rad, float topFrac, float botFrac, double alphaMul)
        {
            float y0 = r.Y + r.Height * topFrac;
            float y1 = r.Y + r.Height * botFrac;
            if (y1 - y0 < 1f) return;

            var old = g.Clip;
            using (var clip = DrawUtil.RoundedRect(r, rad))
            {
                g.SetClip(clip, CombineMode.Intersect);
                int aBody = (int)Math.Round(246 * alphaMul);
                int aEdge = (int)Math.Round(246 * alphaMul);
                using (var br = new SolidBrush(Color.FromArgb(aBody, 72, 76, 86)))
                    g.FillRectangle(br, r.X, y0, r.Width, y1 - y0);
                // Brighter leading lip matching intro_2.15.png!
                float lipH = Math.Min(12f, (y1 - y0) * 0.25f);
                using (var lipBr = new SolidBrush(Color.FromArgb(aEdge, 134, 140, 152)))
                    g.FillRectangle(lipBr, r.X, y1 - lipH, r.Width, lipH);
            }
            g.Clip = old;
        }

        private static void DrawBitmapAlpha(Graphics g, Bitmap bmp, float x, float y, double alpha)
        {
            if (bmp == null || alpha <= 0.005) return;
            if (alpha >= 0.995)
            {
                g.DrawImage(bmp, x, y, bmp.Width, bmp.Height);
                return;
            }
            var cm = new ColorMatrix { Matrix33 = (float)alpha };
            using (var ia = new ImageAttributes())
            {
                ia.SetColorMatrix(cm, ColorMatrixFlag.Default, ColorAdjustType.Bitmap);
                g.DrawImage(bmp, new Rectangle((int)Math.Round(x), (int)Math.Round(y), bmp.Width, bmp.Height),
                    0, 0, bmp.Width, bmp.Height, GraphicsUnit.Pixel, ia);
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

        // Pre-bake Minimalist Monochrome (ЧБ) Results Screen with the user's real skin grade letter!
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

                using (var veil = new LinearGradientBrush(new Rectangle(0, 0, _w, _h),
                    Color.FromArgb(228, 10, 11, 14), Color.FromArgb(196, 12, 13, 16), LinearGradientMode.Horizontal))
                    g.FillRectangle(veil, 0, 0, _w, _h);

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

                // Square overlapping vector mod badges on top-right (ZERO Lazer, ZERO plain text boxes!)
                if (_c.modsList != null && _c.modsList.Length > 0)
                {
                    DrawUtil.DrawModIconStack(g, _c.modsList, _w - padX, 66f * _s, 44f * _s, 1.0f, true);
                }

                float lx = padX;
                float y0 = 205f * _s;

                _tc.Draw(g, "SCORE", FontWeight.SemiBold, 13f * _s, lx, y0, -1, Color.FromArgb(135, 200, 206, 216), 60);
                _tc.Draw(g, DrawUtil.FormatScore(score), FontWeight.Bold, 64f * _s, lx, y0 + 50f * _s, -1, Color.FromArgb(255, 250, 252, 255), 160);

                using (var div = new Pen(Color.FromArgb(34, 255, 255, 255), 1f * _s))
                    g.DrawLine(div, lx, y0 + 112f * _s, lx + 640f * _s, y0 + 112f * _s);

                float hy = y0 + 150f * _s;
                float colStep = 160f * _s;
                DrawResultStatCol(g, lx + colStep * 0, hy, "300",  n300 + "x",  Color.FromArgb(235, 240, 244, 250));
                DrawResultStatCol(g, lx + colStep * 1, hy, "100",  n100 + "x",  Color.FromArgb(215, 218, 224, 232));
                DrawResultStatCol(g, lx + colStep * 2, hy, "50",   n50 + "x",   Color.FromArgb(185, 194, 202, 212));
                DrawResultStatCol(g, lx + colStep * 3, hy, "MISS", nMiss + "x", nMiss > 0 ? Color.FromArgb(242, 240, 128, 124) : Color.FromArgb(150, 180, 186, 196));

                using (var div2 = new Pen(Color.FromArgb(28, 255, 255, 255), 1f * _s))
                    g.DrawLine(div2, lx, hy + 86f * _s, lx + 640f * _s, hy + 86f * _s);

                float my = hy + 124f * _s;
                DrawResultStatCol(g, lx + 0f,         my, "MAX COMBO", maxC + "x", Color.FromArgb(250, 248, 250, 255));
                DrawResultStatCol(g, lx + 215f * _s,  my, "ACCURACY",  acc.ToString("0.00", CultureInfo.InvariantCulture) + "%", Color.FromArgb(250, 248, 250, 255));
                DrawResultStatCol(g, lx + 455f * _s,  my, "UNSTABLE RATE", ur.ToString("0.00", CultureInfo.InvariantCulture), Color.FromArgb(230, 232, 238, 246));

                float py = my + 122f * _s;
                _tc.Draw(g, "PERFORMANCE", FontWeight.SemiBold, 13f * _s, lx, py, -1, Color.FromArgb(135, 200, 206, 216), 60);
                string mainPp = pp.ToString(CultureInfo.InvariantCulture) + " pp";
                float ppW = _tc.Draw(g, mainPp, FontWeight.Bold, 54f * _s, lx, py + 48f * _s, -1, Color.FromArgb(255, 250, 252, 255), 150);
                if (_c.showFcPP && (nMiss > 0 || nSb > 0) && fcPp > pp)
                {
                    _tc.Draw(g, "/  " + fcPp.ToString(CultureInfo.InvariantCulture) + " pp if FC", FontWeight.Medium, 26f * _s,
                        lx + ppW + 20f * _s, py + 54f * _s, -1, Color.FromArgb(165, 206, 212, 224), 100);
                }

                if (_c.hitResults != null && _c.hitResults.Length > 4)
                {
                    float gx = lx, gy = py + 106f * _s, gw = 640f * _s, gh = 246f * _s;
                    int cnt = Math.Min(120, _c.hitResults.Length);
                    var rawHp = new double[cnt];
                    double sumHp = 0, minHp = 1.0;
                    for (int i = 0; i < cnt; i++)
                    {
                        int idx = (int)((long)i * (_c.hitResults.Length - 1) / Math.Max(1, cnt - 1));
                        double v = Math.Max(0.0, Math.Min(1.0, _c.hitResults[idx].hp));
                        rawHp[i] = v;
                        sumHp += v;
                        if (v < minHp) minHp = v;
                    }
                    int avgPct = (int)Math.Round((sumHp / cnt) * 100.0);
                    int minPct = (int)Math.Round(minHp * 100.0);
                    double lenSec = Math.Max(1.0, (_c.mapEnd - _c.mapStart) / (1000.0 * Math.Max(0.5, _c.clockRate)));
                    string lenStr = string.Format(CultureInfo.InvariantCulture, "{0}:{1:00}", (int)(lenSec / 60), (int)(lenSec % 60));

                    _tc.Draw(g, "HP GRAPH", FontWeight.SemiBold, 12.5f * _s, gx, gy - 15f * _s, -1, Color.FromArgb(145, 200, 206, 218), 50);
                    _tc.Draw(g, string.Format(CultureInfo.InvariantCulture, "AVG {0}%   ·   MIN {1}%   ·   DRAIN {2}", avgPct, minPct, lenStr),
                        FontWeight.Medium, 12.5f * _s, gx + gw, gy - 15f * _s, 1, Color.FromArgb(150, 202, 208, 220), 50);

                    using (var gBg = DrawUtil.RoundedRect(new RectangleF(gx, gy, gw, gh), 10f * _s))
                    using (var gbFill = new SolidBrush(Color.FromArgb(118, 6, 7, 10)))
                    using (var gPen = new Pen(Color.FromArgb(38, 255, 255, 255), 1f * _s))
                    {
                        g.FillPath(gbFill, gBg);

                        var oldClip = g.Clip;
                        g.SetClip(gBg, CombineMode.Intersect);

                        float padL = 44f * _s, padR = 14f * _s, padTop = 22f * _s, padBot = 30f * _s;
                        float plotW = gw - padL - padR;
                        float plotH = gh - padTop - padBot;

                        // Subtle horizontal 100% / 50% / 0% gridlines
                        using (var gridPen = new Pen(Color.FromArgb(24, 255, 255, 255), 1f * _s))
                        {
                            for (int gi = 0; gi <= 2; gi++)
                            {
                                float ly = gy + padTop + plotH * (gi / 2f);
                                g.DrawLine(gridPen, gx + padL, ly, gx + gw - padR, ly);
                                string yLbl = gi == 0 ? "100%" : gi == 1 ? "50%" : "0%";
                                _tc.Draw(g, yLbl, FontWeight.Regular, 10.5f * _s, gx + padL - 8f * _s, ly, 1, Color.FromArgb(118, 194, 200, 214), 30);
                            }
                            for (int ti = 0; ti <= 2; ti++)
                            {
                                float lxT = gx + padL + plotW * (ti / 2f);
                                int secT = (int)Math.Round(lenSec * (ti / 2.0));
                                string tLbl = string.Format(CultureInfo.InvariantCulture, "{0}:{1:00}", secT / 60, secT % 60);
                                _tc.Draw(g, tLbl, FontWeight.Regular, 10.5f * _s, lxT, gy + gh - 13f * _s, ti == 0 ? -1 : ti == 2 ? 1 : 0, Color.FromArgb(118, 194, 200, 214), 30);
                            }
                        }

                        var pts = new PointF[cnt];
                        var area = new PointF[cnt + 2];
                        for (int i = 0; i < cnt; i++)
                        {
                            double sm = rawHp[i];
                            if (i > 0 && i < cnt - 1) sm = (rawHp[i - 1] + rawHp[i] * 2.0 + rawHp[i + 1]) * 0.25;
                            float px = gx + padL + plotW * ((float)i / Math.Max(1, cnt - 1));
                            float ppy = gy + padTop + plotH - (float)sm * plotH;
                            pts[i] = new PointF(px, ppy);
                            area[i] = pts[i];
                        }
                        area[cnt] = new PointF(gx + padL + plotW, gy + padTop + plotH);
                        area[cnt + 1] = new PointF(gx + padL, gy + padTop + plotH);

                        using (var areaBr = new LinearGradientBrush(new RectangleF(gx, gy + padTop, gw, plotH + 2f),
                            Color.FromArgb(64, 240, 244, 250), Color.FromArgb(6, 240, 244, 250), LinearGradientMode.Vertical))
                            g.FillPolygon(areaBr, area);
                        using (var linePen = new Pen(Color.FromArgb(236, 244, 246, 250), 2.2f * _s) { LineJoin = LineJoin.Round })
                            g.DrawLines(linePen, pts);

                        // Plot exact red miss markers directly along the HP curve!
                        double spanMs = Math.Max(1.0, _c.mapEnd - _c.mapStart);
                        using (var mPen = new Pen(Color.FromArgb(110, 242, 107, 100), 1.3f * _s))
                        using (var mDot = new SolidBrush(Color.FromArgb(245, 242, 107, 100)))
                        {
                            for (int i = 0; i < _c.hitResults.Length; i++)
                            {
                                var hr = _c.hitResults[i];
                                if (hr.res != 0) continue;
                                float u = (float)Math.Max(0.0, Math.Min(1.0, (hr.t - _c.mapStart) / spanMs));
                                float missX = gx + padL + u * plotW;
                                float missY = gy + padTop + plotH - (float)Math.Max(0.0, Math.Min(1.0, hr.hp)) * plotH;
                                g.DrawLine(mPen, missX, missY, missX, gy + padTop + plotH);
                                g.FillEllipse(mDot, missX - 3.2f * _s, missY - 3.2f * _s, 6.4f * _s, 6.4f * _s);
                            }
                        }

                        g.Clip = oldClip;
                        g.DrawPath(gPen, gBg);
                    }

                    // Clean beatmap stats footer strip right below HP GRAPH
                    var bm = _c.introBeatmap;
                    if (bm != null)
                    {
                        string statsFoot = string.Format(CultureInfo.InvariantCulture,
                            "AR {0:0.##}   ·   OD {1:0.##}   ·   CS {2:0.##}   ·   HP {3:0.##}   ·   {4} BPM",
                            bm.effAr, bm.effOd, bm.cs, bm.hp, bm.bpm > 0 ? bm.bpm : 180);
                        _tc.Draw(g, statsFoot, FontWeight.Medium, 13.5f * _s, gx, gy + gh + 22f * _s, -1, Color.FromArgb(156, 206, 212, 224), 50);
                    }
                    if (!string.IsNullOrEmpty(_c.playedAt))
                    {
                        string dtShort = _c.playedAt.Length >= 16 ? _c.playedAt.Substring(0, 16).Replace("T", " ") : _c.playedAt;
                        _tc.Draw(g, dtShort, FontWeight.Regular, 13f * _s, gx + gw, gy + gh + 22f * _s, 1, Color.FromArgb(132, 196, 202, 214), 50);
                    }
                }

                float rx = _w - 360f * _s;
                float ry = _h * 0.54f;
                bool drewSkinGrade = false;
                using (var gImg = DrawUtil.LoadCleanGradeSprite(_c.rankingSpritePath, _c.fallbackRankingSpritePath))
                {
                    if (gImg != null)
                    {
                        float maxH = 470f * _s, maxW = 420f * _s;
                        float sc = Math.Min(maxW / Math.Max(1, gImg.Width), maxH / Math.Max(1, gImg.Height));
                        float gw = gImg.Width * sc, gh = gImg.Height * sc;
                        g.DrawImage(gImg, rx - gw * 0.5f, ry - gh * 0.5f, gw, gh);
                        drewSkinGrade = true;
                    }
                }

                if (!drewSkinGrade)
                {
                    using (var gp = new GraphicsPath(FillMode.Winding))
                    using (var sfC = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                    {
                        float gSz = (grade.Length > 1 ? 300f : 420f) * _s;
                        gp.AddString(grade, _tc.BoldFamily, (int)_tc.BoldStyle, gSz, new PointF(rx, ry), sfC);
                        gp.FillMode = FillMode.Winding;
                        RectangleF b = gp.GetBounds();
                        if (b.Width > 1 && b.Height > 1)
                        {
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
                            using (var rimPen = new Pen(Color.FromArgb(248, 250, 252, 255), 14f * _s) { LineJoin = LineJoin.Round })
                                g.DrawPath(rimPen, gp);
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

        public void RenderFrame(double videoSec, double mapMs, double dtSec, ref int hitHint, Stream outputStream)
        {
            double hudAlpha = 1.0;
            double resAlpha = 0.0;
            if (_c.showResultsScreen && _c.mapEnd > 0)
            {
                double clockR = _c.clockRate > 0 ? _c.clockRate : 1.0;
                double mapEndVidSec = (_c.mapEnd - _c.startMapMs) / (1000.0 * clockR);
                double rawEndSec = _c.rawDurationSec > 1.0 ? _c.rawDurationSec : (_c.durationSec - 4.0);
                double transitionAnchor = Math.Min(rawEndSec - 0.85, mapEndVidSec + 0.35);

                double hudFadeStart = Math.Max(0.2, transitionAnchor - 0.30);
                double hudFadeDur = 0.45;
                if (videoSec > hudFadeStart)
                {
                    double u = Math.Max(0.0, 1.0 - (videoSec - hudFadeStart) / hudFadeDur);
                    hudAlpha = u * u * (3.0 - 2.0 * u);
                }

                double resFadeStart = Math.Max(0.4, transitionAnchor);
                double resFadeDur = 0.55;
                if (videoSec > resFadeStart)
                {
                    double v = Math.Min(1.0, (videoSec - resFadeStart) / resFadeDur);
                    resAlpha = v * v * (3.0 - 2.0 * v);
                }
            }

            if (hudAlpha <= 0.004 && resAlpha >= 0.996 && _resultsBaked != null)
            {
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

            bool snap = !_hasState;
            if (!_hasState)
            {
                _dispHp = tHp;
                _dispScore = tScore;
                _dispPp = tPp;
                _lastCombo = tCombo;
                _fcRevealAlpha = (nMiss > 0 || nSb > 0) ? 1.0 : 0.0;
                _hasState = true;
            }
            else
            {
                _dispHp    = Smooth(_dispHp, tHp, dtSec, 8.5);
                _dispScore = Smooth(_dispScore, tScore, dtSec, 8.5);
                _dispPp    = Smooth(_dispPp, tPp, dtSec, 8.5);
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

            // Update true vertical rolling Odometer counters!
            _odoScore.Update(tScore, dtSec, snap);
            _odoAcc.Update(tAcc, dtSec, snap);
            _odoCombo.Update(tCombo, dtSec, snap);
            _odoUr.Update(Math.Round(tUr), dtSec, snap);
            _odoPp.Update(tPp, dtSec, snap);
            _odoFcPp.Update(tFcPp, dtSec, snap);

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
                        DrawSymmetricalTopHp(g, _dispHp, videoSec);

                    if (_c.showTopBar || _c.showScore)
                        DrawMinimalTopBar(g, GetBpmAt(mapMs), grade);

                    if (_c.showStrainGraph && _strainLit != null)
                        DrawMinimalStrainGraph(g, progress);

                    if (_c.showHitCounter)
                        DrawHitCounterRow(g, n100, n50, nMiss, nSb);

                    if (_c.showRecords && _c.localRecords != null && _c.localRecords.Length > 0)
                        DrawCpolLeaderboard(g, dtSec, (int)Math.Round(_dispScore), tCombo, tAcc, (int)Math.Round(_dispPp), grade, nMiss);

                    if (_c.showKeyOverlay)
                        DrawMinimalKeys(g, mapMs, dtSec);

                    if (_c.showCombo || _c.showHitError || _c.showUR || _c.showPP || _c.showFcPP)
                        DrawMinimalBottomBar(g, mapMs, dtSec, hitHint);
                }

                // cpol 2-slide Intro Splash Screen layered cleanly over dimmed gameplay at the start!
                if (_c.showIntroCard && videoSec <= (_c.introDurationSec > 1.0 ? _c.introDurationSec : 4.55))
                {
                    DrawIntroOverlay(g, videoSec);
                }

                // Scale ONLY the gameplay HUD pixels cleanly by hudAlpha BEFORE blending Results Screen on top -> ZERO blink!
                if (hudAlpha < 0.999 && hudAlpha > 0.005)
                {
                    using (var tmpHud = (Bitmap)_canvas.Clone())
                    {
                        g.Clear(Color.Transparent);
                        DrawBitmapAlpha(g, tmpHud, 0, 0, hudAlpha);
                    }
                }

                if (resAlpha > 0.004 && _resultsBaked != null)
                {
                    DrawBitmapAlpha(g, _resultsBaked, 0, 0, resAlpha);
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

        // Symmetrical Center-Shrinking Monochrome HP Bar right in the Top-Center space!
        private void DrawSymmetricalTopHp(Graphics g, double hp, double videoSec)
        {
            float cx = _w / 2f;
            float cy = 28f * _s;
            float bw = 300f * _s;
            float bh = 7f * _s;
            float bx = cx - bw * 0.5f;
            float by = cy - bh * 0.5f;
            float hpCl = (float)Math.Max(0.0, Math.Min(1.0, hp));

            // Subtle flanking end-bracket ticks at left & right of the track
            using (var endPen = new Pen(Color.FromArgb(90, 224, 232, 244), 1.4f * _s) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            {
                g.DrawLine(endPen, bx - 7f * _s, cy - 4.5f * _s, bx - 7f * _s, cy + 4.5f * _s);
                g.DrawLine(endPen, bx + bw + 7f * _s, cy - 4.5f * _s, bx + bw + 7f * _s, cy + 4.5f * _s);
            }

            // Recessed dark glass track capsule
            using (var track = DrawUtil.Capsule(new RectangleF(bx, by, bw, bh)))
            using (var bgBr = new SolidBrush(Color.FromArgb(148, 8, 9, 13)))
            using (var rimPen = new Pen(Color.FromArgb(46, 255, 255, 255), 1f * _s))
            {
                g.FillPath(bgBr, track);

                // Subtle 25% / 50% / 75% calibration notches inside empty track
                using (var tickPen = new Pen(Color.FromArgb(30, 255, 255, 255), 1f * _s))
                {
                    g.DrawLine(tickPen, cx - bw * 0.25f, by + 1.5f * _s, cx - bw * 0.25f, by + bh - 1.5f * _s);
                    g.DrawLine(tickPen, cx + bw * 0.25f, by + 1.5f * _s, cx + bw * 0.25f, by + bh - 1.5f * _s);
                }

                // Active HP fill shrinking symmetrically from BOTH edges toward the center!
                if (hpCl > 0.008f)
                {
                    float fw = Math.Max(bh, bw * hpCl);
                    float fx = cx - fw * 0.5f;
                    bool low = hpCl < 0.30f;
                    float lowBlend = low ? Math.Max(0f, Math.Min(1f, (0.30f - hpCl) / 0.22f)) : 0f;
                    float pulse = low ? (float)(0.5 + 0.5 * Math.Sin(videoSec * 9.0)) : 0f;

                    int edgeR = (int)(206 + lowBlend * 44);
                    int edgeG = (int)(214 - lowBlend * 108);
                    int edgeB = (int)(228 - lowBlend * 124);
                    int midR  = 255;
                    int midG  = (int)(255 - lowBlend * 32);
                    int midB  = (int)(255 - lowBlend * 38);

                    // Soft outer bloom glow behind active symmetrical bar
                    int glowA = (int)(44 + lowBlend * (26 + pulse * 24));
                    using (var glPath = DrawUtil.Capsule(new RectangleF(fx - 3f * _s, by - 3.5f * _s, fw + 6f * _s, bh + 7f * _s)))
                    using (var glBr = new SolidBrush(Color.FromArgb(glowA, edgeR, edgeG, edgeB)))
                        g.FillPath(glBr, glPath);

                    var oldClip = g.Clip;
                    g.SetClip(track, CombineMode.Intersect);
                    using (var fillPath = DrawUtil.Capsule(new RectangleF(fx, by, fw, bh)))
                    using (var grad = new LinearGradientBrush(new RectangleF(fx - 1f, by, fw + 2f, bh), Color.White, Color.White, LinearGradientMode.Horizontal))
                    {
                        var cb = new ColorBlend
                        {
                            Positions = new[] { 0f, 0.22f, 0.5f, 0.78f, 1f },
                            Colors = new[]
                            {
                                Color.FromArgb(245, edgeR, edgeG, edgeB),
                                Color.FromArgb(250, midR, midG, midB),
                                Color.FromArgb(255, 255, 255, 255),
                                Color.FromArgb(250, midR, midG, midB),
                                Color.FromArgb(245, edgeR, edgeG, edgeB),
                            }
                        };
                        grad.InterpolationColors = cb;
                        g.FillPath(grad, fillPath);
                    }

                    // Crisp bright tip highlights on both contracting edges!
                    if (fw > bh * 2.2f)
                    {
                        using (var tipBr = new SolidBrush(Color.FromArgb(230, 255, 255, 255)))
                        {
                            g.FillEllipse(tipBr, fx + 1f * _s, by + 1f * _s, bh - 2f * _s, bh - 2f * _s);
                            g.FillEllipse(tipBr, fx + fw - bh + 1f * _s, by + 1f * _s, bh - 2f * _s, bh - 2f * _s);
                        }
                    }
                    g.Clip = oldClip;
                }
                g.DrawPath(rimPen, track);
            }

            // Tiny crisp center diamond anchor right under the center of the bar
            float dr = 2.6f * _s;
            var dia = new[] {
                new PointF(cx, by + bh + 2f * _s),
                new PointF(cx + dr, by + bh + 2f * _s + dr),
                new PointF(cx, by + bh + 2f * _s + dr * 2f),
                new PointF(cx - dr, by + bh + 2f * _s + dr)
            };
            using (var dBr = new SolidBrush(Color.FromArgb(165, 244, 248, 255)))
                g.FillPolygon(dBr, dia);
        }

        // 1. Minimal Ghost Top Telemetry: 100% symmetrically anchored OUTWARD from the centered HP bar!
        private void DrawMinimalTopBar(Graphics g, double bpm, string grade)
        {
            float cx = _w / 2f;
            float hpHalf = 150f * _s;
            float sideGap = 36f * _s;
            float cy = 28f * _s;

            if (_c.showTopBar)
            {
                // Right-to-left from exact (cx - hpHalf - sideGap) so left & right margins to HP bar are IDENTICAL!
                float leftAnchor = cx - hpHalf - sideGap;
                string bpmTxt = Math.Round(bpm).ToString(CultureInfo.InvariantCulture) + " bpm";
                float bpmW = _tc.Draw(g, bpmTxt, FontWeight.Medium, 19f * _s, leftAnchor, cy, 1, Color.FromArgb(215, 232, 238, 248), 145);

                string srTxt = _c.stars.ToString("0.00", CultureInfo.InvariantCulture);
                float srRight = leftAnchor - bpmW - 22f * _s;
                float srW = _tc.Draw(g, srTxt, FontWeight.Bold, 22f * _s, srRight, cy, 1, Color.FromArgb(252, 248, 250, 255), 155);

                float starCx = srRight - srW - 14f * _s;
                using (var sp = DrawUtil.StarPath(starCx, cy, 8.8f * _s, 3.8f * _s))
                using (var sSh = new SolidBrush(Color.FromArgb(140, 0, 0, 0)))
                using (var sBr = new SolidBrush(Color.FromArgb(250, 248, 250, 255)))
                {
                    g.TranslateTransform(0, 1.3f * _s); g.FillPath(sSh, sp); g.TranslateTransform(0, -1.3f * _s);
                    g.FillPath(sBr, sp);
                }
            }

            if (_c.showScore)
            {
                // Left-to-right from exact (cx + hpHalf + sideGap) with FIXED stationary Acc & Grade slots -> ZERO shaking!
                float rightAnchor = cx + hpHalf + sideGap;
                _odoScore.Draw(g, _tc, FontWeight.Bold, 23f * _s, rightAnchor, cy, -1, Color.FromArgb(252, 250, 252, 255), 155);

                float accLeft = rightAnchor + _scoreSlotW + 20f * _s;
                _odoAcc.Draw(g, _tc, FontWeight.Medium, 19.5f * _s, accLeft, cy, -1, Color.FromArgb(234, 236, 242, 250), 145, "", "%");

                float grLeft = accLeft + _accSlotW + 16f * _s;
                _tc.Draw(g, grade, FontWeight.Bold, 24f * _s, grLeft, cy, -1, DrawUtil.GradeColor(grade), 155);
            }
        }

        // 2. Borderless Minimal Ghost Strain Graph (flush 18..312px right above Hit Counters & Leaderboard!)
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

            float ly = _strainPlotRect.Bottom + 13f * _s;
            DrawLegendItem(g, _strainPlotRect.Left, ly, Color.FromArgb(255, 106, 206, 112), "aim");
            DrawLegendItem(g, _strainPlotRect.Left + _strainPlotRect.Width * 0.38f, ly, Color.FromArgb(255, 236, 240, 246), "speed");
            float readW = 19f * _s + _tc.MeasureWidth("reading", FontWeight.Medium, 13f * _s, Color.White, 125);
            DrawLegendItem(g, _strainPlotRect.Right - readW, ly, Color.FromArgb(255, 232, 82, 74), "reading");
        }

        private void DrawLegendItem(Graphics g, float x, float cy, Color col, string text)
        {
            using (var pill = DrawUtil.Capsule(new RectangleF(x, cy - 2.6f * _s, 14f * _s, 5.2f * _s)))
            using (var br = new SolidBrush(col))
                g.FillPath(br, pill);

            _tc.Draw(g, text, FontWeight.Medium, 13f * _s, x + 19f * _s, cy, -1, Color.FromArgb(230, 232, 238, 246), 125);
        }

        // 3. Dedicated Hit Counter Block (100 / 50 / MISS / SB) — evenly aligned flush to 18..312px right above Leaderboard!
        private void DrawHitCounterRow(Graphics g, int n100, int n50, int nMiss, int nSb)
        {
            float colLeft = _strainPlotRect.Left;
            float colRight = _strainPlotRect.Right;
            float baseY = _h * 0.40f - 54f * _s;
            float step = (colRight - colLeft - 36f * _s) / 3f;

            DrawStatColumn(g, colLeft + step * 0f, baseY, "100",  n100,  Color.FromArgb(255, 110, 232, 136));
            DrawStatColumn(g, colLeft + step * 1f, baseY, "50",   n50,   Color.FromArgb(255, 245, 196, 81));
            DrawStatColumn(g, colLeft + step * 2f, baseY, "MISS", nMiss, Color.FromArgb(255, 242, 107, 100));
            DrawStatColumn(g, colRight - 36f * _s, baseY, "SB",   nSb,   Color.FromArgb(255, 214, 140, 255));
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

        // 3b. Authentic cpol Live Climbing Leaderboard (smooth slide/overtake animations, avatars + corner grade + PP + mods!)
        private void DrawCpolLeaderboard(Graphics g, double dtSec, int curScore, int curCombo, double curAcc, int curPp, string curGrade, int curMiss)
        {
            var all = new List<LocalRecord>(_c.localRecords.Length + 1);
            for (int i = 0; i < _c.localRecords.Length; i++)
            {
                var r = _c.localRecords[i];
                if (r != null) all.Add(r);
            }
            var curRow = new LocalRecord
            {
                id = "__CURRENT__",
                player = string.IsNullOrEmpty(_c.playerName) ? "You" : _c.playerName,
                score = curScore,
                maxCombo = curCombo,
                acc = curAcc,
                pp = curPp,
                grade = curGrade,
                misses = curMiss,
                mods = _c.modsList ?? new string[0],
                isCurrent = true
            };
            all.Add(curRow);
            all.Sort((a, b) =>
            {
                int cmp = b.score.CompareTo(a.score);
                if (cmp != 0) return cmp;
                return b.isCurrent.CompareTo(a.isCurrent);
            });

            int curRankIdx = all.FindIndex(x => x.isCurrent);
            int maxVisible = 7;
            int winStart = Math.Max(0, curRankIdx - (maxVisible - 1));
            int winEnd = Math.Min(all.Count - 1, winStart + maxVisible - 1);
            if (winEnd - winStart + 1 < maxVisible && winStart > 0)
                winStart = Math.Max(0, winEnd - maxVisible + 1);

            // Vertically centered on the left edge (flush with Strain Graph & Hit Counters above!)
            float topY = _h * 0.40f;
            float rowH = 54f * _s;
            float rowStep = 58f * _s;
            float clipTop = topY - 12f * _s;
            float clipH = maxVisible * rowStep + 22f * _s;

            // Update smooth animated Y & Alpha for EVERY row so overtaken players glide smoothly downward & fade!
            var drawList = new List<Tuple<LocalRecord, int, LbAnimState>>();
            for (int i = 0; i < all.Count; i++)
            {
                var r = all[i];
                string rid = string.IsNullOrEmpty(r.id) ? ("r_" + i + "_" + r.player) : r.id;
                LbAnimState st;
                if (!_lbAnim.TryGetValue(rid, out st))
                {
                    st = new LbAnimState();
                    _lbAnim[rid] = st;
                }

                bool inWin = (i >= winStart && i <= winEnd);
                float slotRel = i - winStart;
                float targetY = topY + slotRel * rowStep;
                float targetAlpha = inWin ? (r.isCurrent ? 1.0f : (slotRel == 0 && winStart > 0 ? 0.56f : 0.68f)) : 0.0f;

                if (!st.Init)
                {
                    st.Y = targetY;
                    st.Alpha = targetAlpha;
                    st.Init = true;
                }
                else
                {
                    st.Y = (float)Smooth(st.Y, targetY, dtSec, 10.5);
                    st.Alpha = (float)Smooth(st.Alpha, targetAlpha, dtSec, 9.5);
                }

                if (st.Alpha > 0.025f && st.Y + rowH > clipTop - 10f && st.Y < clipTop + clipH + 10f)
                {
                    drawList.Add(Tuple.Create(r, i + 1, st));
                }
            }

            // Draw non-current rows first, then current player row on top so overtaking looks silky clean!
            var oldClip = g.Clip;
            g.SetClip(new RectangleF(0, clipTop, 420f * _s, clipH), CombineMode.Intersect);
            for (int pass = 0; pass < 2; pass++)
            {
                for (int k = 0; k < drawList.Count; k++)
                {
                    var item = drawList[k];
                    bool isCur = item.Item1.isCurrent;
                    if ((pass == 0 && isCur) || (pass == 1 && !isCur)) continue;
                    DrawCpolLeaderboardRow(g, item.Item1, item.Item2, item.Item3.Y, rowH, item.Item3.Alpha);
                }
            }
            g.Clip = oldClip;
        }

        private void DrawCpolLeaderboardRow(Graphics g, LocalRecord r, int rankNum, float ry, float rowH, float alpha)
        {
            int aFull = (int)Math.Round(255 * Math.Max(0f, Math.Min(1f, alpha)));
            if (aFull < 8) return;

            float rowW = 312f * _s;

            // Current player highlight: subtle dark gradient backdrop + bright left white vertical pill!
            if (r.isCurrent)
            {
                using (var bgRect = DrawUtil.RoundedRect(new RectangleF(0, ry + 2f * _s, rowW + 8f * _s, rowH - 4f * _s), 8f * _s))
                using (var bgBr = new LinearGradientBrush(new RectangleF(0, ry, rowW + 10f * _s, rowH),
                    Color.FromArgb((int)(168 * alpha), 6, 7, 10), Color.FromArgb((int)(25 * alpha), 6, 7, 10), LinearGradientMode.Horizontal))
                    g.FillPath(bgBr, bgRect);

                // Left bright white indicator bar with soft glow (matching lb_9s.png & lb_25s.png!)
                using (var gl = DrawUtil.Capsule(new RectangleF(-1f * _s, ry + 8f * _s, 7f * _s, rowH - 16f * _s)))
                using (var glBr = new SolidBrush(Color.FromArgb((int)(72 * alpha), 255, 255, 255)))
                    g.FillPath(glBr, gl);
                using (var bar = DrawUtil.Capsule(new RectangleF(0f, ry + 10f * _s, 4f * _s, rowH - 20f * _s)))
                using (var barBr = new SolidBrush(Color.FromArgb(aFull, 252, 253, 255)))
                    g.FillPath(barBr, bar);
            }

            // Rank number column (left)
            Color rankCol = r.isCurrent ? Color.FromArgb(aFull, 248, 250, 255) : Color.FromArgb(aFull, 198, 204, 214);
            _tc.Draw(g, rankNum.ToString(CultureInfo.InvariantCulture), FontWeight.SemiBold, 14.5f * _s, 22f * _s, ry + rowH * 0.5f, 0, rankCol, 125);

            // Square rounded avatar (42x42) + corner grade badge
            float avSz = 42f * _s;
            float avX = 42f * _s;
            float avY = ry + (rowH - avSz) * 0.5f;
            Bitmap avBmp = r.isCurrent ? _playerLbAvatar : (!string.IsNullOrWhiteSpace(r.avatarPath) && _lbAvatars.ContainsKey(r.avatarPath) ? _lbAvatars[r.avatarPath] : null);

            if (avBmp != null)
            {
                DrawBitmapAlpha(g, avBmp, avX, avY, r.isCurrent ? alpha : alpha * 0.78f);
            }
            else
            {
                using (var ph = DrawUtil.RoundedRect(new RectangleF(avX, avY, avSz, avSz), 7f * _s))
                using (var phBr = new SolidBrush(Color.FromArgb((int)(165 * alpha), 38, 42, 52)))
                    g.FillPath(phBr, ph);
                string ini = string.IsNullOrEmpty(r.player) ? "?" : r.player.Substring(0, 1).ToUpperInvariant();
                _tc.Draw(g, ini, FontWeight.Bold, 17f * _s, avX + avSz * 0.5f, avY + avSz * 0.5f, 0, Color.FromArgb(aFull, 210, 216, 228), 80);
            }

            // Grade letter tucked neatly in bottom-right of avatar (consistent SS/S everywhere, silver for HD/FL!)
            string rawGr = string.IsNullOrEmpty(r.grade) ? "S" : r.grade;
            string gr = (rawGr == "X" || rawGr == "XH") ? "SS" : (rawGr == "SH" ? "S" : rawGr);
            Color grCol = (rawGr == "XH" || rawGr == "SH") ? Color.FromArgb(255, 224, 232, 246) : DrawUtil.GradeColor(gr);
            float grPx = gr.Length > 1 ? 13.5f * _s : 16f * _s;
            _tc.Draw(g, gr, FontWeight.Bold, grPx, avX + avSz - 2.5f * _s, avY + avSz - 6.5f * _s, 1, Color.FromArgb(aFull, grCol.R, grCol.G, grCol.B), 210);

            // 2-Line Telemetry right of avatar
            float tx = avX + avSz + 10f * _s;
            float topLineY = ry + 15.5f * _s;
            float botLineY = ry + 37.5f * _s;
            float rightEdge = rowW - 6f * _s;

            Color mainCol = r.isCurrent ? Color.FromArgb(aFull, 255, 255, 255) : Color.FromArgb(aFull, 218, 224, 234);
            Color subCol  = r.isCurrent ? Color.FromArgb(aFull, 224, 230, 240) : Color.FromArgb(aFull, 172, 178, 190);

            string nm = r.player ?? "Player";
            if (nm.Length > 13) nm = nm.Substring(0, 12) + "…";
            _tc.Draw(g, nm, r.isCurrent ? FontWeight.SemiBold : FontWeight.Medium, 15.5f * _s, tx, topLineY, -1, mainCol, 130);

            // Bottom-left: Compact Score (11.4M / 731.5K) + Combo + Red Misses
            string scTxt = DrawUtil.FormatCompactScore(r.score);
            _tc.Draw(g, scTxt, FontWeight.Medium, 14f * _s, tx, botLineY, -1, subCol, 120);

            string cbTxt = r.maxCombo.ToString(CultureInfo.InvariantCulture) + "x";
            float cbRight = rightEdge - 72f * _s;
            if (r.misses > 0)
            {
                string mTxt = r.misses.ToString(CultureInfo.InvariantCulture);
                float mW = _tc.Draw(g, mTxt, FontWeight.SemiBold, 13.5f * _s, cbRight, botLineY, 1, Color.FromArgb(aFull, 224, 92, 92), 120);
                _tc.Draw(g, cbTxt, FontWeight.Medium, 14f * _s, cbRight - mW - 6f * _s, botLineY, 1, subCol, 120);
            }
            else
            {
                _tc.Draw(g, cbTxt, FontWeight.Medium, 14f * _s, cbRight, botLineY, 1, subCol, 120);
            }

            // Right column: PP (top) + Accuracy (bottom)
            if (r.pp > 0 || r.isCurrent)
            {
                string ppTxt = DrawUtil.FormatScore(r.pp) + "pp";
                _tc.Draw(g, ppTxt, FontWeight.Bold, 16.5f * _s, rightEdge, topLineY, 1, mainCol, 135);
            }
            string accTxt = r.acc.ToString("0.00", CultureInfo.InvariantCulture) + "%";
            _tc.Draw(g, accTxt, FontWeight.Medium, 13.5f * _s, rightEdge, botLineY, 1, subCol, 120);

            // Far-right square overlapping vector Mod icons with drop shadow!
            if (r.mods != null && r.mods.Length > 0)
            {
                DrawUtil.DrawModIconStack(g, r.mods, rowW + 10f * _s, ry + rowH * 0.5f, 24f * _s, r.isCurrent ? alpha : alpha * 0.85f, false);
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

        // 5. Minimal Ghost Bottom Bar with true cpol Odometer rolling Combo, UR, PP & FC PP!
        private void DrawMinimalBottomBar(Graphics g, double mapMs, double dtSec, int hitIdx)
        {
            float cx = _w / 2f;
            float baseY = _h - 36f * _s;

            if (_c.showCombo)
            {
                float punchScale = 1f + (float)(_comboPunch * 0.14);
                float comboSize = 30f * _s * punchScale;
                _odoCombo.Draw(g, _tc, FontWeight.Bold, comboSize, cx - 188f * _s, baseY, 1, Color.FromArgb(252, 250, 252, 255), 165, "", "x");
            }

            if (_c.showPP || _c.showFcPP)
            {
                float px = cx + 188f * _s;
                bool showFcNow = _c.showFcPP && _fcRevealAlpha > 0.02;
                if (_c.showPP && showFcNow)
                {
                    float ppW = _odoPp.Draw(g, _tc, FontWeight.Bold, 28f * _s, px, baseY, -1, Color.FromArgb(252, 250, 252, 255), 165);
                    int fcA = (int)(196 * _fcRevealAlpha);
                    _odoFcPp.Draw(g, _tc, FontWeight.Medium, 18.5f * _s, px + ppW + 9f * _s, baseY + 3f * _s, -1, Color.FromArgb(fcA, 212, 220, 234), 145, "/", "pp");
                }
                else if (_c.showPP)
                {
                    _odoPp.Draw(g, _tc, FontWeight.Bold, 28f * _s, px, baseY, -1, Color.FromArgb(252, 250, 252, 255), 165, "", "pp");
                }
                else if (showFcNow)
                {
                    int fcA = (int)(252 * _fcRevealAlpha);
                    _odoFcPp.Draw(g, _tc, FontWeight.Bold, 26f * _s, px, baseY, -1, Color.FromArgb(fcA, 250, 252, 255), 165, "", "pp");
                }
            }

            if (_c.showUR)
            {
                float urTop = _h - 72f * _s;
                _tc.Draw(g, "UR", FontWeight.SemiBold, 11.5f * _s, cx, urTop + 5f * _s, 0, Color.FromArgb(200, 208, 218, 232), 140);
                _odoUr.Draw(g, _tc, FontWeight.Bold, 19.5f * _s, cx, urTop + 23f * _s, 0, Color.FromArgb(252, 250, 252, 255), 150);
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
            if (_introSlide1Head != null) _introSlide1Head.Dispose();
            if (_introSlide1Body != null) _introSlide1Body.Dispose();
            if (_introSlide2Head != null) _introSlide2Head.Dispose();
            if (_introSlide2Body != null) _introSlide2Body.Dispose();
            if (_introSlide2Foot != null) _introSlide2Foot.Dispose();
            if (_playerLbAvatar != null) _playerLbAvatar.Dispose();
            foreach (var kv in _lbAvatars) kv.Value.Dispose();
            _lbAvatars.Clear();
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
                    renderer.RenderFrame(videoSec, mapMs, dtSec, ref hitHint, stdout);
                }
                stdout.Flush();
            }
            return 0;
        }
    }
}
