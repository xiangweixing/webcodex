using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

[assembly: AssemblyTitle("web-codex")]
[assembly: AssemblyProduct("web-codex")]
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

namespace WebCodexDesktop {
 static class Program {
  const string AppUserModelId = "WebCodex.Desktop.v2";

  [System.Runtime.InteropServices.DllImport("shell32.dll", SetLastError = true)]
  static extern int SetCurrentProcessExplicitAppUserModelID(
   [System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.LPWStr)] string appId
  );

  static void RegisterAppIdentity() {
   try {
    var iconPath = Path.Combine(Data.Root, "windows", "desktop", "app-icon.png");
    using (var key = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Classes\AppUserModelId\" + AppUserModelId)) {
     if (key != null) {
      key.SetValue("DisplayName", "web-codex");
      if (File.Exists(iconPath)) key.SetValue("IconUri", iconPath);
      key.SetValue("IconBackgroundColor", "0");
     }
    }
    SetCurrentProcessExplicitAppUserModelID(AppUserModelId);
   } catch {}
  }

  [STAThread]
  public static void Main(string[] args) {
   if (args.Contains("--self-test")) {
    Environment.Exit(SelfTest.Run());
    return;
   }
   RegisterAppIdentity();
   bool first;
   using (var mutex = new Mutex(true, "Local\\WebCodexDesktop-v1", out first)) {
    if (!first) {
     var settings = Data.ReadDesktopSettings();
     var lang = Data.S(settings, "language");
     if (!string.IsNullOrEmpty(lang)) I18n.Preference = lang;
     MessageBox.Show(I18n.T("err.alreadyRunning"), "web-codex");
     return;
    }
    var app = new Application();
    app.Resources = (ResourceDictionary)XamlReader.Parse(Theme.Resources);
    Theme.FollowSystem(app);
    app.Run(new MainWindow());
   }
  }
 }

 static class Theme {
  public const string Resources = @"<ResourceDictionary xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml'>
   <Style TargetType='TextBlock'><Setter Property='FontFamily' Value='Segoe UI Variable Text, Segoe UI, Microsoft YaHei UI'/><Setter Property='FontSize' Value='13.5'/></Style>
   <Style TargetType='Button'>
    <Setter Property='Background' Value='{DynamicResource Surface}'/>
    <Setter Property='Foreground' Value='{DynamicResource Ink}'/>
    <Setter Property='BorderBrush' Value='{DynamicResource Line}'/>
    <Setter Property='BorderThickness' Value='1'/>
    <Setter Property='Padding' Value='13,7'/>
    <Setter Property='FontSize' Value='12.5'/>
    <Setter Property='Cursor' Value='Hand'/>
    <Setter Property='Template'>
     <Setter.Value>
      <ControlTemplate TargetType='Button'>
       <Border x:Name='Box' Background='{TemplateBinding Background}' BorderBrush='{TemplateBinding BorderBrush}' BorderThickness='{TemplateBinding BorderThickness}' CornerRadius='8' Padding='{TemplateBinding Padding}'>
        <ContentPresenter HorizontalAlignment='{TemplateBinding HorizontalContentAlignment}' VerticalAlignment='Center'/>
       </Border>
       <ControlTemplate.Triggers>
        <Trigger Property='IsMouseOver' Value='True'><Setter TargetName='Box' Property='BorderBrush' Value='{DynamicResource Focus}'/><Setter TargetName='Box' Property='Opacity' Value='0.94'/></Trigger>
        <Trigger Property='IsPressed' Value='True'><Setter TargetName='Box' Property='Opacity' Value='0.82'/></Trigger>
        <Trigger Property='IsEnabled' Value='False'><Setter TargetName='Box' Property='Opacity' Value='0.55'/></Trigger>
       </ControlTemplate.Triggers>
      </ControlTemplate>
     </Setter.Value>
    </Setter>
   </Style>
   <Style TargetType='TextBox'>
    <Setter Property='Background' Value='{DynamicResource Surface}'/>
    <Setter Property='Foreground' Value='{DynamicResource Ink}'/>
    <Setter Property='BorderBrush' Value='{DynamicResource Line}'/>
    <Setter Property='BorderThickness' Value='1'/>
    <Setter Property='Padding' Value='10,6'/>
    <Setter Property='FontSize' Value='13.5'/>
    <Setter Property='VerticalContentAlignment' Value='Center'/>
    <Setter Property='Template'>
     <Setter.Value>
      <ControlTemplate TargetType='TextBox'>
       <Border x:Name='Border' Background='{TemplateBinding Background}' BorderBrush='{TemplateBinding BorderBrush}' BorderThickness='{TemplateBinding BorderThickness}' CornerRadius='8'>
        <ScrollViewer x:Name='PART_ContentHost' Margin='{TemplateBinding Padding}'/>
       </Border>
       <ControlTemplate.Triggers>
        <Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='Border' Property='BorderBrush' Value='{DynamicResource Focus}'/></Trigger>
       </ControlTemplate.Triggers>
      </ControlTemplate>
     </Setter.Value>
    </Setter>
   </Style>
   <Style TargetType='CheckBox'><Setter Property='FontSize' Value='12.5'/><Setter Property='Foreground' Value='{DynamicResource Ink}'/><Setter Property='VerticalContentAlignment' Value='Center'/></Style>
   <Style TargetType='ComboBoxItem'>
    <Setter Property='Background' Value='{DynamicResource Surface}'/><Setter Property='Foreground' Value='{DynamicResource Ink}'/><Setter Property='Padding' Value='10,6'/>
    <Setter Property='Template'><Setter.Value><ControlTemplate TargetType='ComboBoxItem'><Border Background='{TemplateBinding Background}' Padding='{TemplateBinding Padding}'><ContentPresenter/></Border></ControlTemplate></Setter.Value></Setter>
    <Style.Triggers><Trigger Property='IsSelected' Value='True'><Setter Property='Background' Value='{DynamicResource Selected}'/><Setter Property='Foreground' Value='{DynamicResource SelectedInk}'/></Trigger><Trigger Property='IsHighlighted' Value='True'><Setter Property='Background' Value='{DynamicResource Accent}'/><Setter Property='Foreground' Value='{DynamicResource OnAccent}'/></Trigger></Style.Triggers>
   </Style>
   <Style TargetType='ComboBox'>
    <Setter Property='Foreground' Value='{DynamicResource Ink}'/><Setter Property='FontSize' Value='12.5'/>
    <Setter Property='Template'><Setter.Value><ControlTemplate TargetType='ComboBox'><Grid>
     <ToggleButton Foreground='{DynamicResource Ink}' Focusable='False' ClickMode='Press' IsChecked='{Binding IsDropDownOpen, RelativeSource={RelativeSource TemplatedParent}, Mode=TwoWay}'>
      <ToggleButton.Template><ControlTemplate TargetType='ToggleButton'><Border Background='{DynamicResource Surface}' BorderBrush='{DynamicResource Line}' BorderThickness='1' CornerRadius='8'><ContentPresenter/></Border></ControlTemplate></ToggleButton.Template>
      <Grid Margin='10,5'><Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition Width='16'/></Grid.ColumnDefinitions><ContentPresenter Content='{TemplateBinding SelectionBoxItem}' ContentTemplate='{TemplateBinding SelectionBoxItemTemplate}' VerticalAlignment='Center'/><Path Grid.Column='1' Data='M 1 2 L 5 6 L 9 2' Stroke='{DynamicResource Muted}' HorizontalAlignment='Right' VerticalAlignment='Center'/></Grid>
     </ToggleButton>
     <Popup Name='PART_Popup' Placement='Bottom' AllowsTransparency='True' IsOpen='{TemplateBinding IsDropDownOpen}' Focusable='False'><Border MinWidth='{Binding ActualWidth, RelativeSource={RelativeSource TemplatedParent}}' Background='{DynamicResource Surface}' BorderBrush='{DynamicResource Line}' BorderThickness='1' CornerRadius='8' Padding='3'><ScrollViewer MaxHeight='{TemplateBinding MaxDropDownHeight}' VerticalScrollBarVisibility='Auto'><ItemsPresenter/></ScrollViewer></Border></Popup>
    </Grid></ControlTemplate></Setter.Value></Setter>
   </Style>
  </ResourceDictionary>";

  public static Color ColorOf(string hex) { return (Color)ColorConverter.ConvertFromString(hex); }
  static LinearGradientBrush Gradient(string a, string b, string c) {
   var br = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(1, 1) };
   br.GradientStops.Add(new GradientStop(ColorOf(a), 0));
   br.GradientStops.Add(new GradientStop(ColorOf(b), 0.52));
   br.GradientStops.Add(new GradientStop(ColorOf(c), 1));
   return br;
  }

  static ResourceDictionary activePalette;
  public static void ApplyPalette(ResourceDictionary target, bool dark, bool high, bool transparent) {
   var p = new ResourceDictionary();
   Action<string, string, string, Color> tone = (name, light, night, contrast) => {
    p[name] = new SolidColorBrush(high ? contrast : ColorOf(dark ? night : light));
   };
   var ink = SystemColors.WindowTextColor;
   var surf = SystemColors.WindowColor;
   tone("Ink", "#162436", "#EEF4FC", ink);
   tone("Muted", "#53677D", "#A5B8CC", ink);
   tone("Surface", "#FFFFFF", "#1B2838", surf);
   tone("Inset", "#EEF3F8", "#233347", surf);
   tone("Line", "#CBD6E2", "#3B5168", SystemColors.WindowFrameColor);
   tone("Focus", "#1668C4", "#6BB8FF", SystemColors.HighlightColor);
   tone("Accent", "#1862B5", "#5EAFFF", SystemColors.HighlightColor);
   tone("OnAccent", "#FFFFFF", "#0D1F33", SystemColors.HighlightTextColor);
   tone("Selected", "#DFEEFC", "#2B4661", SystemColors.HighlightColor);
   tone("SelectedInk", "#134B8A", "#E3F1FF", SystemColors.HighlightTextColor);

   // 3-segment capsule semantic tones
   tone("CapTrack", "#E8EEF5", "#14202E", surf);
   tone("CapReadOnlyBg", "#64748B", "#475569", SystemColors.GrayTextColor);
   tone("CapReadOnlyFg", "#FFFFFF", "#F8FAFC", SystemColors.HighlightTextColor);
   tone("CapReadWriteBg", "#1D6FE2", "#2F81F7", SystemColors.HighlightColor);
   tone("CapReadWriteFg", "#FFFFFF", "#FFFFFF", SystemColors.HighlightTextColor);
   tone("CapSuperBg", "#129157", "#18A968", SystemColors.HighlightColor);
   tone("CapSuperFg", "#FFFFFF", "#FFFFFF", SystemColors.HighlightTextColor);

   tone("ToneBlue", "#1D6FE2", "#6CB6FF", ink);
   tone("ToneGreen", "#129157", "#4CD995", ink);
   tone("ToneAmber", "#B45309", "#F6B96E", ink);
   tone("ToneRed", "#C9333F", "#FF8B94", ink);

   tone("DiffAddBg", "#E6F6EC", "#163325", surf);
   tone("DiffAddFg", "#116329", "#7EE787", ink);
   tone("DiffDelBg", "#FDECEE", "#3A1C22", surf);
   tone("DiffDelFg", "#A4262C", "#FFA198", ink);
   tone("DiffHunkBg", "#EAF2FC", "#1B3048", surf);
   tone("DiffHunkFg", "#0969DA", "#79C0FF", ink);

   p["Clear"] = Brushes.Transparent;
   p["Canvas"] = high ? p["Surface"] : (dark ? Gradient("#0F1722", "#142131", "#182738") : Gradient("#F4F7FB", "#E7EFF8", "#E3ECF7"));
   p["Glass"] = high || !transparent ? p["Surface"] : (dark ? Gradient("#F2233447", "#E61B2A3A", "#EA172433") : Gradient("#FAFFFFFF", "#EBF6FBFF", "#E4EDF7FC"));
   p["Rim"] = high || !transparent ? p["Line"] : (dark ? Gradient("#88526D89", "#443A5066", "#554C6884") : Gradient("#FFFFFFFF", "#D8C2D4E6", "#E5DCE7F2"));
   p["Elevation"] = high || !transparent ? null : new System.Windows.Media.Effects.DropShadowEffect { Color = ColorOf("#2C4761"), Opacity = dark ? 0.22 : 0.08, BlurRadius = 12, ShadowDepth = 2 };

   if (activePalette != null && target.MergedDictionaries.Contains(activePalette)) {
    target.MergedDictionaries[target.MergedDictionaries.IndexOf(activePalette)] = p;
   } else {
    target.MergedDictionaries.Add(p);
   }
   activePalette = p;
  }

  static bool Personalization(string name, bool fallback) {
   const string key = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
   try {
    var v = Microsoft.Win32.Registry.GetValue(key, name, null);
    return v == null ? fallback : Convert.ToInt32(v) != 0;
   } catch { return fallback; }
  }

  public static void FollowSystem(Application app) {
   Action refresh = () => ApplyPalette(app.Resources, !Personalization("AppsUseLightTheme", true), SystemParameters.HighContrast, Personalization("EnableTransparency", true));
   refresh();
   Microsoft.Win32.UserPreferenceChangedEventHandler onChange = (s, e) => {
    if (!app.Dispatcher.HasShutdownStarted) app.Dispatcher.BeginInvoke(refresh);
   };
   Microsoft.Win32.SystemEvents.UserPreferenceChanged += onChange;
   app.Exit += (s, e) => Microsoft.Win32.SystemEvents.UserPreferenceChanged -= onChange;
  }

  public static readonly FontFamily UiFont = new FontFamily("Segoe UI Variable Text, Segoe UI, Microsoft YaHei UI");
  public static readonly FontFamily MonoFont = new FontFamily("Cascadia Mono, Consolas, Microsoft YaHei UI");

  static System.Windows.Media.Imaging.BitmapImage cachedAppIcon;
  public static System.Windows.Media.Imaging.BitmapImage AppIcon {
   get {
    if (cachedAppIcon == null) {
     var iconPath = Path.Combine(Data.Root, "windows", "desktop", "app-icon.png");
     if (File.Exists(iconPath)) {
      var bi = new System.Windows.Media.Imaging.BitmapImage();
      bi.BeginInit();
      bi.CacheOption = System.Windows.Media.Imaging.BitmapCacheOption.OnLoad;
      bi.UriSource = new Uri(iconPath);
      bi.EndInit();
      bi.Freeze();
      cachedAppIcon = bi;
     }
    }
    return cachedAppIcon;
   }
  }

  public static void ApplyWindow(Window w) {
   w.FontFamily = UiFont;
   w.FontSize = 13.5;
   w.UseLayoutRounding = true;
   if (AppIcon != null) w.Icon = AppIcon;
   w.SetResourceReference(Control.ForegroundProperty, "Ink");
   w.SetResourceReference(Control.BackgroundProperty, "Canvas");
  }

  public static TextBlock Text(string text, double size = 13.5, string color = "Ink", bool bold = false) {
   var t = new TextBlock { Text = text, FontSize = size, TextWrapping = TextWrapping.Wrap, FontFamily = UiFont };
   if (bold || size >= 18) t.FontWeight = FontWeights.SemiBold;
   t.SetResourceReference(TextBlock.ForegroundProperty, color);
   return t;
  }

  public static Button Btn(string label, Action onClick, bool primary = false) {
   var b = new Button { Content = label, Margin = new Thickness(0, 0, 8, 0) };
   if (primary) {
    b.SetResourceReference(Control.BackgroundProperty, "Accent");
    b.SetResourceReference(Control.ForegroundProperty, "OnAccent");
    b.SetResourceReference(Control.BorderBrushProperty, "Accent");
   }
   b.Click += (s, e) => onClick();
   return b;
  }

  public static Border Card(UIElement child, int pad = 18, bool glass = false) {
   var b = new Border {
    CornerRadius = new CornerRadius(glass ? 16 : 12),
    BorderThickness = new Thickness(1),
    Padding = new Thickness(pad),
    Child = child
   };
   b.SetResourceReference(Border.BackgroundProperty, glass ? "Glass" : "Surface");
   b.SetResourceReference(Border.BorderBrushProperty, glass ? "Rim" : "Line");
   if (glass) b.SetResourceReference(UIElement.EffectProperty, "Elevation");
   return b;
  }

  public static ScrollViewer Scroll(UIElement child) {
   return new ScrollViewer { Content = child, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
  }

  public static WrapPanel Row(params UIElement[] items) {
   var p = new WrapPanel { Orientation = Orientation.Horizontal };
   foreach (var item in items) p.Children.Add(item);
   return p;
  }

  public static void Field(StackPanel p, string label, UIElement input) {
   var l = Text(label, 12, "Muted");
   l.Margin = new Thickness(0, 14, 0, 6);
   p.Children.Add(l);
   p.Children.Add(input);
  }
 }

 sealed class ModeCapsule : Border {
  static readonly string[] ModeKeys = { "readonly", "readwrite", "super" };
  string currentMode;
  readonly Action<string> onChanged;
  readonly double segWidth;
  readonly Border thumb;
  readonly TranslateTransform thumbTransform;
  readonly TextBlock[] labels = new TextBlock[3];

  bool dragging;
  bool moved;
  double dragStartX;
  double thumbStartX;
  int previewIndex;

  public string Mode {
   get { return currentMode; }
   set {
    currentMode = string.IsNullOrEmpty(value) ? "readonly" : value;
    int idx = IndexOfMode(currentMode);
    AnimateToIndex(idx, false);
    ApplyVisualIndex(idx);
   }
  }

  static int IndexOfMode(string m) {
   if (m == "readwrite") return 1;
   if (m == "super") return 2;
   return 0;
  }

  public ModeCapsule(string initialMode, Action<string> onChanged) {
   this.onChanged = onChanged;
   segWidth = I18n.IsZh ? 82.0 : 100.0;
   double totalWidth = segWidth * 3.0;

   CornerRadius = new CornerRadius(19);
   BorderThickness = new Thickness(1);
   Padding = new Thickness(3);
   Height = 38;
   Width = totalWidth + 8;
   Cursor = Cursors.Arrow;
   ToolTip = I18n.T("mode.dragHint");
   SetResourceReference(BackgroundProperty, "CapTrack");
   SetResourceReference(BorderBrushProperty, "Line");

   var track = new Grid {
    Width = totalWidth,
    Height = 30,
    ClipToBounds = true,
    Background = Brushes.Transparent
   };
   for (int i = 0; i < 3; i++) {
    track.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(segWidth) });
   }

   // Subtle vertical slot dividers
   for (int i = 1; i <= 2; i++) {
    var divider = new Border {
     Width = 1,
     Height = 14,
     Opacity = 0.45,
     HorizontalAlignment = HorizontalAlignment.Left,
     VerticalAlignment = VerticalAlignment.Center,
     IsHitTestVisible = false
    };
    divider.SetResourceReference(BackgroundProperty, "Line");
    Grid.SetColumn(divider, i);
    track.Children.Add(divider);
   }

   thumbTransform = new TranslateTransform(0, 0);
   thumb = new Border {
    Width = segWidth,
    Height = 30,
    CornerRadius = new CornerRadius(15),
    HorizontalAlignment = HorizontalAlignment.Left,
    VerticalAlignment = VerticalAlignment.Center,
    RenderTransform = thumbTransform,
    Cursor = Cursors.SizeWE,
    Effect = new System.Windows.Media.Effects.DropShadowEffect {
     Color = Theme.ColorOf("#0F172A"),
     Opacity = 0.20,
     BlurRadius = 6,
     ShadowDepth = 1
    }
   };

   // Physical draggable slider knob inside the left side of the capsule thumb
   var knob = new Border {
    Width = 22,
    Height = 22,
    CornerRadius = new CornerRadius(11),
    Margin = new Thickness(4, 0, 0, 0),
    HorizontalAlignment = HorizontalAlignment.Left,
    VerticalAlignment = VerticalAlignment.Center,
    Background = new SolidColorBrush(Color.FromRgb(255, 255, 255)),
    BorderBrush = new SolidColorBrush(Color.FromArgb(70, 15, 23, 42)),
    BorderThickness = new Thickness(1),
    Effect = new System.Windows.Media.Effects.DropShadowEffect {
     Color = Theme.ColorOf("#0F172A"),
     Opacity = 0.16,
     BlurRadius = 3,
     ShadowDepth = 1
    }
   };
   var grip = new StackPanel {
    Orientation = Orientation.Horizontal,
    HorizontalAlignment = HorizontalAlignment.Center,
    VerticalAlignment = VerticalAlignment.Center
   };
   for (int g = 0; g < 3; g++) {
    grip.Children.Add(new Border {
     Width = 1.5,
     Height = 9,
     CornerRadius = new CornerRadius(0.75),
     Margin = new Thickness(g == 1 ? 2 : 0, 0, g == 1 ? 2 : 0, 0),
     Background = new SolidColorBrush(Color.FromRgb(100, 116, 139))
    });
   }
   knob.Child = grip;
   thumb.Child = knob;

   Grid.SetColumnSpan(thumb, 3);
   track.Children.Add(thumb);

   string[] captions = { I18n.T("mode.readonly"), I18n.T("mode.readwrite"), I18n.T("mode.super") };
   for (int i = 0; i < 3; i++) {
    var txt = new TextBlock {
     Text = captions[i],
     FontSize = 12,
     Margin = new Thickness(24, 0, 4, 0),
     HorizontalAlignment = HorizontalAlignment.Center,
     VerticalAlignment = VerticalAlignment.Center,
     IsHitTestVisible = false
    };
    Grid.SetColumn(txt, i);
    track.Children.Add(txt);
    labels[i] = txt;
   }

   track.MouseLeftButtonDown += (s, e) => {
    var pos = e.GetPosition(track);
    double curX = thumbTransform.X;
    if (pos.X < curX - 4 || pos.X > curX + segWidth + 4) {
     // Click-only on non-thumb area is intentionally ignored
     return;
    }
    dragging = true;
    moved = false;
    dragStartX = pos.X;
    thumbStartX = curX;
    previewIndex = IndexOfMode(currentMode);
    thumbTransform.BeginAnimation(TranslateTransform.XProperty, null);
    thumbTransform.X = curX;
    track.CaptureMouse();
    e.Handled = true;
   };

   track.MouseMove += (s, e) => {
    if (!dragging) return;
    var pos = e.GetPosition(track);
    double dx = pos.X - dragStartX;
    if (!moved && Math.Abs(dx) >= 6.0) moved = true;
    if (!moved) return;
    double nextX = Math.Max(0.0, Math.Min(segWidth * 2.0, thumbStartX + dx));
    thumbTransform.X = nextX;
    int nearest = Math.Max(0, Math.Min(2, (int)Math.Round(nextX / segWidth)));
    if (nearest != previewIndex) {
     previewIndex = nearest;
     ApplyVisualIndex(nearest);
    }
   };

   Action finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    if (track.IsMouseCaptured) track.ReleaseMouseCapture();
    int oldIdx = IndexOfMode(currentMode);
    int targetIdx = moved ? Math.Max(0, Math.Min(2, (int)Math.Round(thumbTransform.X / segWidth))) : oldIdx;
    moved = false;
    AnimateToIndex(targetIdx, true);
    ApplyVisualIndex(targetIdx);
    if (targetIdx != oldIdx) {
     currentMode = ModeKeys[targetIdx];
     if (this.onChanged != null) this.onChanged(currentMode);
    }
   };

   track.MouseLeftButtonUp += (s, e) => finishDrag();
   track.LostMouseCapture += (s, e) => finishDrag();

   Child = track;
   Mode = initialMode;
  }

  void AnimateToIndex(int idx, bool animate) {
   double targetX = idx * segWidth;
   if (!animate) {
    thumbTransform.BeginAnimation(TranslateTransform.XProperty, null);
    thumbTransform.X = targetX;
    return;
   }
   var anim = new DoubleAnimation(targetX, TimeSpan.FromMilliseconds(150)) {
    EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
   };
   thumbTransform.BeginAnimation(TranslateTransform.XProperty, anim);
  }

  void ApplyVisualIndex(int activeIdx) {
   string bgKey = activeIdx == 0 ? "CapReadOnlyBg" : (activeIdx == 1 ? "CapReadWriteBg" : "CapSuperBg");
   string fgKey = activeIdx == 0 ? "CapReadOnlyFg" : (activeIdx == 1 ? "CapReadWriteFg" : "CapSuperFg");
   thumb.SetResourceReference(BackgroundProperty, bgKey);
   for (int i = 0; i < 3; i++) {
    if (i == activeIdx) {
     labels[i].SetResourceReference(TextBlock.ForegroundProperty, fgKey);
     labels[i].FontWeight = FontWeights.SemiBold;
    } else {
     labels[i].SetResourceReference(TextBlock.ForegroundProperty, "Muted");
     labels[i].FontWeight = FontWeights.Normal;
    }
   }
  }
 }

 sealed class ProjectDialog : Window {
  public Dictionary<string, object> ResultPayload { get; private set; }
  readonly TextBox dirBox, nameBox, idBox;
  readonly TextBlock modeDescText;
  readonly ModeCapsule capsule;
  readonly bool isEdit;
  string autoGeneratedId = "";

  public ProjectDialog(Dictionary<string, object> existing) {
   isEdit = existing != null;
   Title = I18n.T(isEdit ? "dlg.editTitle" : "dlg.addTitle");
   double waW = SystemParameters.WorkArea.Width > 0 ? SystemParameters.WorkArea.Width : 1280;
   double waH = SystemParameters.WorkArea.Height > 0 ? SystemParameters.WorkArea.Height : 800;
   Width = Math.Min(650, waW * 0.9);
   Height = Math.Min(isEdit ? 540 : 590, waH * 0.9);
   MinWidth = Math.Min(560, waW * 0.9);
   MinHeight = Math.Min(520, waH * 0.9);
   ResizeMode = ResizeMode.CanResize;
   WindowStartupLocation = WindowStartupLocation.CenterOwner;
   Theme.ApplyWindow(this);

   var form = new StackPanel();
   dirBox = new TextBox { FontFamily = Theme.MonoFont, FontSize = 12.5 };
   nameBox = new TextBox();
   idBox = new TextBox { FontFamily = Theme.MonoFont, FontSize = 12.5 };

   var dirRow = new Grid();
   dirRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
   dirRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
   dirRow.Children.Add(dirBox);
   var browseBtn = Theme.Btn(I18n.T("dlg.browse"), () => {
    var picked = Data.PickFolder(this, dirBox.Text);
    if (string.IsNullOrEmpty(picked)) return;
    dirBox.Text = picked;
    if (!isEdit) {
     var folderName = Path.GetFileName(picked.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
     if (string.IsNullOrWhiteSpace(nameBox.Text) && !string.IsNullOrEmpty(folderName)) {
      nameBox.Text = folderName;
     }
     var slug = Regex.Replace((folderName ?? "project").ToLowerInvariant(), @"[^a-z0-9_-]+", "-").Trim('-');
     if (string.IsNullOrEmpty(slug)) slug = "project";
     if (string.IsNullOrWhiteSpace(idBox.Text) || idBox.Text == autoGeneratedId) {
      autoGeneratedId = slug;
      idBox.Text = slug;
     }
    }
   });
   browseBtn.Margin = new Thickness(8, 0, 0, 0);
   Grid.SetColumn(browseBtn, 1);
   dirRow.Children.Add(browseBtn);
   Theme.Field(form, I18n.T("dlg.dir"), dirRow);

   Theme.Field(form, I18n.T("dlg.name"), nameBox);
   Theme.Field(form, I18n.T("dlg.id"), idBox);

   modeDescText = Theme.Text("", 12, "Muted");
   modeDescText.Margin = new Thickness(0, 8, 0, 0);
   modeDescText.MinHeight = 42;

   string initialMode = isEdit ? Data.S(existing, "mode") : "readonly";
   if (string.IsNullOrEmpty(initialMode)) initialMode = "readonly";

   capsule = new ModeCapsule(initialMode, (m) => {
    modeDescText.Text = I18n.T("mode." + m + ".desc");
   });
   capsule.HorizontalAlignment = HorizontalAlignment.Left;
   modeDescText.Text = I18n.T("mode." + initialMode + ".desc");

   Theme.Field(form, I18n.T("dlg.mode"), capsule);
   form.Children.Add(modeDescText);

   if (isEdit) {
    dirBox.Text = Data.S(existing, "directory");
    nameBox.Text = Data.S(existing, "name");
    idBox.Text = Data.S(existing, "id");
    idBox.IsEnabled = false;
   }

   var saveBtn = Theme.Btn(I18n.T(isEdit ? "dlg.save" : "dlg.addBtn"), Submit, true);
   saveBtn.IsDefault = true;
   var cancelBtn = Theme.Btn(I18n.T("dlg.cancel"), () => { DialogResult = false; });
   cancelBtn.IsCancel = true;
   var actions = Theme.Row(saveBtn, cancelBtn);
   actions.Margin = new Thickness(0, 22, 0, 0);
   form.Children.Add(actions);

   var shell = new Border { Padding = new Thickness(16), Child = Theme.Card(Theme.Scroll(form), 20) };
   Content = shell;
  }

  void Submit() {
   if (string.IsNullOrWhiteSpace(dirBox.Text)) {
    MessageBox.Show(this, I18n.IsZh ? "请选择项目目录。" : "Please select a project directory.", Title);
    return;
   }
   if (string.IsNullOrWhiteSpace(nameBox.Text)) {
    MessageBox.Show(this, I18n.IsZh ? "请填写显示名称。" : "Please enter a display name.", Title);
    return;
   }
   if (!isEdit && !Regex.IsMatch(idBox.Text.Trim(), @"^[a-zA-Z0-9_-]{1,80}$")) {
    MessageBox.Show(this, I18n.IsZh ? "项目 ID 只能包含字母、数字、横线和下划线。" : "Project ID must contain only letters, numbers, hyphens, or underscores.", Title);
    return;
   }
   ResultPayload = new Dictionary<string, object> {
    {"id", idBox.Text.Trim()},
    {"name", nameBox.Text.Trim()},
    {"directory", dirBox.Text.Trim()},
    {"mode", capsule.Mode}
   };
   DialogResult = true;
  }
 }

 static class ActivityTimestamp {
  public static string Format(string timestamp, string format, TimeZoneInfo timeZone) {
   DateTimeOffset parsed;
   if (string.IsNullOrEmpty(timestamp) || timestamp.Length < 19 ||
       !DateTimeOffset.TryParse(timestamp, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out parsed)) {
    return timestamp;
   }

   return TimeZoneInfo.ConvertTime(parsed, timeZone).ToString(format, CultureInfo.InvariantCulture);
  }
 }

 sealed class ActivityDiffDialog : Window {
  public ActivityDiffDialog(Dictionary<string, object> item, Action<string> onNotice) {
   Title = I18n.T("act.diffTitle");
   double waW = SystemParameters.WorkArea.Width > 0 ? SystemParameters.WorkArea.Width : 1280;
   double waH = SystemParameters.WorkArea.Height > 0 ? SystemParameters.WorkArea.Height : 800;
   Width = Math.Min(860, waW * 0.9);
   Height = Math.Min(640, waH * 0.9);
   MinWidth = Math.Min(560, waW * 0.85);
   MinHeight = Math.Min(420, waH * 0.85);
   ResizeMode = ResizeMode.CanResize;
   WindowStartupLocation = WindowStartupLocation.CenterOwner;
   Theme.ApplyWindow(this);

   var root = new Grid { Margin = new Thickness(16) };
   root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
   root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
   root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

   var projectName = Data.S(item, "projectName");
   var tool = Data.S(item, "tool");
   var target = Data.S(item, "target");
   var at = ActivityTimestamp.Format(Data.S(item, "at"), "yyyy-MM-dd HH:mm:ss", TimeZoneInfo.Local);
   var diffText = Data.S(item, "diff");

   int added = 0, removed = 0;
   object statsObj;
   if (item.TryGetValue("stats", out statsObj) && statsObj is Dictionary<string, object>) {
    var st = (Dictionary<string, object>)statsObj;
    if (st.ContainsKey("added")) int.TryParse(Convert.ToString(st["added"]), out added);
    if (st.ContainsKey("removed")) int.TryParse(Convert.ToString(st["removed"]), out removed);
   }

   var headGrid = new Grid();
   headGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
   headGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

   var info = new StackPanel();
   var titleRow = new WrapPanel { Orientation = Orientation.Horizontal };
   titleRow.Children.Add(Theme.Text(projectName + "  ·  " + tool, 15.5, "Ink", true));
   if (added > 0 || removed > 0) {
    var statText = string.Format("+{0}  -{1}", added, removed);
    var pill = new Border {
     CornerRadius = new CornerRadius(6),
     Padding = new Thickness(8, 2, 8, 2),
     Margin = new Thickness(10, 0, 0, 0),
     VerticalAlignment = VerticalAlignment.Center
    };
    pill.SetResourceReference(Border.BackgroundProperty, "Inset");
    var pt = new TextBlock { Text = statText, FontFamily = Theme.MonoFont, FontSize = 11.5, FontWeight = FontWeights.SemiBold };
    pt.SetResourceReference(TextBlock.ForegroundProperty, added >= removed ? "ToneGreen" : "ToneRed");
    pill.Child = pt;
    titleRow.Children.Add(pill);
   }
   info.Children.Add(titleRow);

   var meta = new TextBlock {
    Text = (string.IsNullOrEmpty(target) ? "" : target + "   ·   ") + at,
    FontFamily = Theme.MonoFont,
    FontSize = 11.5,
    TextWrapping = TextWrapping.Wrap,
    Margin = new Thickness(0, 5, 0, 0)
   };
   meta.SetResourceReference(TextBlock.ForegroundProperty, "Muted");
   info.Children.Add(meta);
   headGrid.Children.Add(info);

   var copyBtn = Theme.Btn(I18n.T("act.copyDiff"), () => {
    try {
     if (!string.IsNullOrEmpty(diffText)) {
      Clipboard.SetText(diffText);
      if (onNotice != null) onNotice(I18n.T("act.copiedDiff"));
     }
    } catch {}
   });
   copyBtn.IsEnabled = !string.IsNullOrEmpty(diffText);
   copyBtn.VerticalAlignment = VerticalAlignment.Center;
   copyBtn.Margin = new Thickness(12, 0, 0, 0);
   Grid.SetColumn(copyBtn, 1);
   headGrid.Children.Add(copyBtn);

   var headCard = Theme.Card(headGrid, 14, true);
   headCard.Margin = new Thickness(0, 0, 0, 12);
   root.Children.Add(headCard);

   var rtb = new RichTextBox {
    IsReadOnly = true,
    FontFamily = Theme.MonoFont,
    FontSize = 12.5,
    BorderThickness = new Thickness(0),
    Background = Brushes.Transparent,
    VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
    HorizontalScrollBarVisibility = ScrollBarVisibility.Auto,
    Padding = new Thickness(4)
   };
   rtb.Document.PageWidth = 2400;
   rtb.Document.PagePadding = new Thickness(0);

   if (string.IsNullOrWhiteSpace(diffText)) {
    var p = new System.Windows.Documents.Paragraph(new System.Windows.Documents.Run(I18n.T("act.noDiff"))) {
     Margin = new Thickness(4)
    };
    p.SetResourceReference(System.Windows.Documents.TextElement.ForegroundProperty, "Muted");
    rtb.Document.Blocks.Add(p);
   } else {
    var lines = diffText.Replace("\r\n", "\n").Split('\n');
    foreach (var line in lines) {
     var para = new System.Windows.Documents.Paragraph {
      Margin = new Thickness(0),
      Padding = new Thickness(6, 1.5, 6, 1.5)
     };
     var run = new System.Windows.Documents.Run(line.Length == 0 ? " " : line);
     if (line.StartsWith("+++") || line.StartsWith("---")) {
      para.FontWeight = FontWeights.SemiBold;
      para.SetResourceReference(System.Windows.Documents.TextElement.ForegroundProperty, "Ink");
     } else if (line.StartsWith("@@")) {
      para.SetResourceReference(System.Windows.Documents.Block.BackgroundProperty, "DiffHunkBg");
      para.SetResourceReference(System.Windows.Documents.TextElement.ForegroundProperty, "DiffHunkFg");
     } else if (line.StartsWith("+")) {
      para.SetResourceReference(System.Windows.Documents.Block.BackgroundProperty, "DiffAddBg");
      para.SetResourceReference(System.Windows.Documents.TextElement.ForegroundProperty, "DiffAddFg");
     } else if (line.StartsWith("-")) {
      para.SetResourceReference(System.Windows.Documents.Block.BackgroundProperty, "DiffDelBg");
      para.SetResourceReference(System.Windows.Documents.TextElement.ForegroundProperty, "DiffDelFg");
     } else {
      para.SetResourceReference(System.Windows.Documents.TextElement.ForegroundProperty, "Muted");
     }
     para.Inlines.Add(run);
     rtb.Document.Blocks.Add(para);
    }
   }

   var bodyCard = Theme.Card(rtb, 10);
   Grid.SetRow(bodyCard, 1);
   root.Children.Add(bodyCard);

   var closeBtn = Theme.Btn(I18n.T("act.close"), () => Close(), true);
   closeBtn.IsCancel = true;
   closeBtn.HorizontalAlignment = HorizontalAlignment.Right;
   closeBtn.Margin = new Thickness(0, 12, 0, 0);
   Grid.SetRow(closeBtn, 2);
   root.Children.Add(closeBtn);

   Content = root;
  }
 }

 sealed class MainWindow : Window {
  int page = 0;
  bool backendStopped, backendChanging, refreshing, quitting, tunnelBusy, checkingTunnel, lastTunnelReady;
  bool globalWriteEnabled = true;
  string lastMcpCallAt = "";
  string nodeExe;
  string tunnelStateKey = "tun.badge.none";
  string tunnelLogText = "";
  string secretKey = "";
  string pendingSecret = "";
  string pendingTunnelId = "";
  bool updatingKey;
  bool autoConnect = true;

  Process tunnelProc;
  readonly string tunnelClient = Path.Combine(Data.Root, "windows", "bin", "tunnel-client.exe");

  Grid contentHost;
  StackPanel navContainer;
  TextBlock headingText, subheadingText, svcStatusText, tunStatusBadge, toastText, langLabelText, localHintText;
  ComboBox langCombo;
  Button backendToggleBtn;
  readonly Dictionary<int, Button> navButtons = new Dictionary<int, Button>();

  // Projects page controls
  StackPanel projectsListPanel;
  TextBlock projectStatsText;
  CheckBox globalWriteBox;

  // Tunnel page controls
  TextBox tunnelIdBox, keyBox, tunnelLogBox;
  TextBlock tunnelStatusBanner, mcpObservedText, keyHintText;
  CheckBox autoConnectBox;
  Button tunnelConnectBtn, tunnelDisconnectBtn, tunnelClearBtn;

  // Activity page controls
  StackPanel activityListPanel;
  ComboBox actFilterCombo, actProjectCombo;

  List<Dictionary<string, object>> projects = new List<Dictionary<string, object>>();
  List<Dictionary<string, object>> activityItems = new List<Dictionary<string, object>>();
  Forms.NotifyIcon tray;
  DispatcherTimer pollTimer;

  static readonly string[] NavGlyphs = {
   "M1,4 H7 L9,6 H17 V15 H1 Z",
   "M1,6 H16 M12,2 L16,6 L12,10 M17,13 H2 M6,9 L2,13 L6,17",
   "M2,3 H16 V15 H2 Z M5,7 H13 M5,11 H10"
  };

  static System.Drawing.Icon LoadIconNoLock(string filePath, System.Drawing.Size desiredSize) {
   var bytes = File.ReadAllBytes(filePath);
   using (var ms = new MemoryStream(bytes)) {
    using (var tmp = new System.Drawing.Icon(ms, desiredSize)) {
     return (System.Drawing.Icon)tmp.Clone();
    }
   }
  }

  public MainWindow() {
   var settings = Data.ReadDesktopSettings();
   var lang = Data.S(settings, "language");
   if (lang == "zh" || lang == "en" || lang == "system") I18n.Preference = lang;
   if (settings.ContainsKey("autoConnect")) autoConnect = Data.B(settings, "autoConnect");

   double waW = SystemParameters.WorkArea.Width > 0 ? SystemParameters.WorkArea.Width : 1280;
   double waH = SystemParameters.WorkArea.Height > 0 ? SystemParameters.WorkArea.Height : 800;
   Title = "web-codex";
   MinWidth = Math.Min(880, waW * 0.9);
   MinHeight = Math.Min(580, waH * 0.85);
   Width = Math.Min(1160, waW * 0.94);
   Height = Math.Min(780, waH * 0.92);
   WindowStartupLocation = WindowStartupLocation.CenterScreen;
   Theme.ApplyWindow(this);

   BuildShell();
   SetupTray();
   SetupShortcuts();

   Navigate(0);
   Loaded += async (s, e) => { await StartBackendAndAutoConnect(); };
   pollTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
   pollTimer.Tick += async (s, e) => {
    await RefreshBackendState();
    if (!backendChanging && !backendStopped && (page == 1 || TunnelRunning() || lastTunnelReady)) {
     await PollTunnelReadiness();
    }
    if (page == 2 && !backendStopped) await LoadActivity();
   };
   pollTimer.Start();
  }

  void SetupShortcuts() {
   PreviewKeyDown += (s, e) => {
    if ((Keyboard.Modifiers & ModifierKeys.Control) == ModifierKeys.Control) {
     if (e.Key == Key.D1 || e.Key == Key.NumPad1) { Navigate(0); e.Handled = true; }
     else if (e.Key == Key.D2 || e.Key == Key.NumPad2) { Navigate(1); e.Handled = true; }
     else if (e.Key == Key.D3 || e.Key == Key.NumPad3) { Navigate(2); e.Handled = true; }
    }
   };
  }

  void BuildShell() {
   var root = new Grid();
   root.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(224) });
   root.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
   Content = root;

   // Left sidebar
   var side = new Grid();
   side.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
   side.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
   side.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
   var rail = Theme.Card(side, 0, true);
   rail.Margin = new Thickness(12, 12, 0, 12);
   root.Children.Add(rail);

   var brand = new StackPanel { Margin = new Thickness(20, 24, 16, 18) };
   var brandRow = new StackPanel { Orientation = Orientation.Horizontal };
   brandRow.Children.Add(new Image {
    Source = Theme.AppIcon,
    Width = 28, Height = 28, Margin = new Thickness(0, 0, 10, 0)
   });
   brandRow.Children.Add(Theme.Text("web-codex", 19, "Ink", true));
   brand.Children.Add(brandRow);
   side.Children.Add(brand);

   navContainer = new StackPanel { Margin = new Thickness(12, 4, 12, 0) };
   Grid.SetRow(navContainer, 1);
   side.Children.Add(navContainer);
   RebuildNavButtons();

   var bottom = new StackPanel { Margin = new Thickness(16, 12, 16, 18) };
   langLabelText = Theme.Text(I18n.T("lang.label"), 11.5, "Muted");
   langLabelText.Margin = new Thickness(0, 0, 0, 5);
   bottom.Children.Add(langLabelText);

   langCombo = new ComboBox { Margin = new Thickness(0, 0, 0, 14) };
   PopulateLanguageCombo();
   langCombo.SelectionChanged += (s, e) => {
    var item = langCombo.SelectedItem as ComboBoxItem;
    if (item == null) return;
    var next = Convert.ToString(item.Tag);
    if (next == I18n.Preference) return;
    I18n.Preference = next;
    Data.UpdateDesktopSettings(d => { d["language"] = next; });
    ApplyLanguage();
   };
   bottom.Children.Add(langCombo);

   svcStatusText = Theme.Text(I18n.T("svc.connecting"), 11.5, "Muted");
   svcStatusText.Margin = new Thickness(0, 0, 0, 4);
   bottom.Children.Add(svcStatusText);

   tunStatusBadge = Theme.Text(I18n.T(tunnelStateKey), 11.5, "Muted");
   tunStatusBadge.Margin = new Thickness(0, 0, 0, 10);
   bottom.Children.Add(tunStatusBadge);

   backendToggleBtn = Theme.Btn(I18n.T("svc.stopBtn"), ToggleBackend);
   backendToggleBtn.Margin = new Thickness(0);
   bottom.Children.Add(backendToggleBtn);

   localHintText = Theme.Text(I18n.T("svc.localHint"), 10.5, "Muted");
   localHintText.Margin = new Thickness(0, 8, 0, 0);
   bottom.Children.Add(localHintText);

   Grid.SetRow(bottom, 2);
   side.Children.Add(bottom);

   // Main workspace
   var main = new Grid { Margin = new Thickness(14, 12, 14, 10) };
   main.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
   main.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
   main.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
   Grid.SetColumn(main, 1);
   root.Children.Add(main);

   var headStack = new StackPanel();
   headingText = Theme.Text("", 24, "Ink", true);
   subheadingText = Theme.Text("", 12.5, "Muted");
   subheadingText.Margin = new Thickness(0, 5, 0, 0);
   headStack.Children.Add(headingText);
   headStack.Children.Add(subheadingText);
   var headerCard = Theme.Card(headStack, 16, true);
   headerCard.Margin = new Thickness(0, 0, 0, 12);
   main.Children.Add(headerCard);

   contentHost = new Grid();
   Grid.SetRow(contentHost, 1);
   main.Children.Add(contentHost);

   toastText = Theme.Text(I18n.T("ready"), 12, "Muted");
   toastText.Margin = new Thickness(4, 10, 0, 0);
   Grid.SetRow(toastText, 2);
   main.Children.Add(toastText);
  }

  void PopulateLanguageCombo() {
   langCombo.Items.Clear();
   var opts = new[] {
    Tuple.Create("system", I18n.T("lang.system")),
    Tuple.Create("zh", I18n.T("lang.zh")),
    Tuple.Create("en", I18n.T("lang.en"))
   };
   foreach (var opt in opts) {
    var item = new ComboBoxItem { Tag = opt.Item1, Content = opt.Item2 };
    langCombo.Items.Add(item);
    if (opt.Item1 == I18n.Preference) langCombo.SelectedItem = item;
   }
  }

  void RebuildNavButtons() {
   navContainer.Children.Clear();
   navButtons.Clear();
   string[] keys = { "nav.projects", "nav.tunnel", "nav.activity" };
   for (int i = 0; i < keys.Length; i++) {
    int idx = i;
    var b = Theme.Btn("", () => Navigate(idx));
    b.Background = Brushes.Transparent;
    b.BorderBrush = Brushes.Transparent;
    b.BorderThickness = new Thickness(1);
    b.HorizontalContentAlignment = HorizontalAlignment.Left;
    b.Padding = new Thickness(12, 11, 10, 11);
    b.Margin = new Thickness(0, 2, 0, 4);

    var glyph = new System.Windows.Shapes.Path {
     Data = Geometry.Parse(NavGlyphs[idx]),
     Width = 16, Height = 16, Stretch = Stretch.Uniform,
     StrokeThickness = 1.5, Margin = new Thickness(0, 0, 10, 0),
     VerticalAlignment = VerticalAlignment.Center
    };
    glyph.SetBinding(System.Windows.Shapes.Shape.StrokeProperty, new Binding("Foreground") { Source = b });
    var caption = new TextBlock { Text = I18n.T(keys[idx]), FontSize = 13.5, VerticalAlignment = VerticalAlignment.Center };
    caption.SetBinding(TextBlock.ForegroundProperty, new Binding("Foreground") { Source = b });
    var row = new StackPanel { Orientation = Orientation.Horizontal };
    row.Children.Add(glyph);
    row.Children.Add(caption);
    b.Content = row;

    navButtons[idx] = b;
    navContainer.Children.Add(b);
   }
  }

  void ApplyLanguage() {
   RebuildNavButtons();
   langLabelText.Text = I18n.T("lang.label");
   PopulateLanguageCombo();
   svcStatusText.Text = backendStopped ? I18n.T("svc.stopped") : I18n.T("svc.online");
   backendToggleBtn.Content = I18n.T(backendStopped ? "svc.startBtn" : "svc.stopBtn");
   tunStatusBadge.Text = I18n.T(tunnelStateKey);
   localHintText.Text = I18n.T("svc.localHint");
   toastText.Text = I18n.T("ready");
   RebuildTrayMenu();
   Navigate(page);
  }

  void SetupTray() {
   tray = new Forms.NotifyIcon {
    Icon = LoadIconNoLock(Path.Combine(Data.Root, "windows", "desktop", "app.ico"), Forms.SystemInformation.SmallIconSize),
    Text = "web-codex",
    Visible = true
   };
   RebuildTrayMenu();
   tray.DoubleClick += (s, e) => Dispatcher.Invoke(new Action(RestoreWindow));
   Closing += (s, e) => {
    if (!quitting) {
     e.Cancel = true;
     Hide();
     tray.ShowBalloonTip(2000, "web-codex", I18n.T("tray.minimized"), Forms.ToolTipIcon.None);
    }
   };
  }

  void RebuildTrayMenu() {
   if (tray == null) return;
   var menu = new Forms.ContextMenuStrip();
   menu.Items.Add(I18n.T("tray.open"), null, (s, e) => Dispatcher.Invoke(new Action(RestoreWindow)));
   menu.Items.Add(I18n.T("tray.reconnect"), null, (s, e) => Dispatcher.Invoke(new Action(async () => await ReconnectTunnelFromTray())));
   menu.Items.Add(I18n.T("tray.exit"), null, (s, e) => Dispatcher.Invoke(new Action(ExitApp)));
   tray.ContextMenuStrip = menu;
  }

  void RestoreWindow() { Show(); WindowState = WindowState.Normal; Activate(); }
  void Notice(string msg) { toastText.Text = msg; }
  void ShowError(Exception ex) {
   Notice(ex.Message);
   MessageBox.Show(this, ex.Message, I18n.T("err.title"), MessageBoxButton.OK, MessageBoxImage.Information);
  }

  void Navigate(int idx) {
   page = idx;
   foreach (var pair in navButtons) {
    bool active = pair.Key == idx;
    pair.Value.SetResourceReference(Control.BackgroundProperty, active ? "Selected" : "Clear");
    pair.Value.SetResourceReference(Control.ForegroundProperty, active ? "SelectedInk" : "Muted");
    pair.Value.FontWeight = active ? FontWeights.SemiBold : FontWeights.Normal;
   }
   contentHost.Children.Clear();
   if (idx == 0) {
    headingText.Text = I18n.T("nav.projects");
    subheadingText.Text = I18n.T("sub.projects");
    RenderProjectsPage();
   } else if (idx == 1) {
    headingText.Text = I18n.T("nav.tunnel");
    subheadingText.Text = I18n.T("sub.tunnel");
    RenderTunnelPage();
   } else {
    headingText.Text = I18n.T("nav.activity");
    subheadingText.Text = I18n.T("sub.activity");
    RenderActivityPage();
   }
  }

  // ==================== Page 1: Projects ====================
  void RenderProjectsPage() {
   var outer = new Grid();
   outer.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
   outer.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

   var topBar = new Grid();
   topBar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
   topBar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

   var leftInfo = new StackPanel();
   projectStatsText = Theme.Text("", 13.5, "Ink", true);
   leftInfo.Children.Add(projectStatsText);
   globalWriteBox = new CheckBox {
    Content = I18n.T("proj.globalWrite"),
    IsChecked = globalWriteEnabled,
    Margin = new Thickness(0, 8, 0, 0)
   };
   globalWriteBox.Click += async (s, e) => {
    bool next = globalWriteBox.IsChecked == true;
    try {
     await Task.Run(() => Data.Api("/settings", "POST", new { globalWriteEnabled = next }));
     globalWriteEnabled = next;
    } catch (Exception ex) {
     globalWriteBox.IsChecked = globalWriteEnabled;
     ShowError(ex);
    }
   };
   leftInfo.Children.Add(globalWriteBox);
   topBar.Children.Add(leftInfo);

   var addBtn = Theme.Btn(I18n.T("proj.add"), AddProject, true);
   addBtn.Margin = new Thickness(12, 0, 0, 0);
   addBtn.VerticalAlignment = VerticalAlignment.Center;
   Grid.SetColumn(addBtn, 1);
   topBar.Children.Add(addBtn);

   var topCard = Theme.Card(topBar, 16);
   topCard.Margin = new Thickness(0, 0, 0, 12);
   outer.Children.Add(topCard);

   projectsListPanel = new StackPanel();
   var scroll = Theme.Scroll(projectsListPanel);
   Grid.SetRow(scroll, 1);
   outer.Children.Add(scroll);

   contentHost.Children.Add(outer);
   FillProjectCards();
  }

  void FillProjectCards() {
   if (projectsListPanel == null) return;
   projectsListPanel.Children.Clear();
   int ro = 0, rw = 0, sup = 0;
   foreach (var p in projects) {
    var m = Data.S(p, "mode");
    if (m == "readwrite") rw++;
    else if (m == "super") sup++;
    else ro++;
   }
   if (projectStatsText != null) {
    projectStatsText.Text = I18n.T("proj.stats", projects.Count, ro, rw, sup);
   }
   if (globalWriteBox != null) globalWriteBox.IsChecked = globalWriteEnabled;

   if (projects.Count == 0) {
    var empty = new StackPanel { Margin = new Thickness(6) };
    empty.Children.Add(Theme.Text(I18n.T("proj.emptyTitle"), 15, "Ink", true));
    var desc = Theme.Text(I18n.T("proj.emptyDesc"), 13, "Muted");
    desc.Margin = new Thickness(0, 6, 0, 0);
    empty.Children.Add(desc);
    projectsListPanel.Children.Add(Theme.Card(empty, 22));
    return;
   }

   foreach (var p in projects) {
    var id = Data.S(p, "id");
    var name = Data.S(p, "name");
    var dir = Data.S(p, "directory");
    var mode = Data.S(p, "mode");
    if (string.IsNullOrEmpty(mode)) mode = "readonly";
    var gitBranch = Data.S(p, "gitBranch");
    bool available = Data.B(p, "available");

    var cardGrid = new Grid();
    cardGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
    cardGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

    var info = new StackPanel();
    var titleRow = new WrapPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
    var nameTxt = Theme.Text(name, 15.5, "Ink", true);
    nameTxt.VerticalAlignment = VerticalAlignment.Center;
    titleRow.Children.Add(nameTxt);

    var idPill = new Border {
     CornerRadius = new CornerRadius(6),
     Padding = new Thickness(7, 2, 7, 2),
     Margin = new Thickness(10, 0, 0, 0),
     VerticalAlignment = VerticalAlignment.Center
    };
    idPill.SetResourceReference(Border.BackgroundProperty, "Inset");
    idPill.Child = new TextBlock { Text = id, FontFamily = Theme.MonoFont, FontSize = 11.5 };
    titleRow.Children.Add(idPill);

    if (!string.IsNullOrEmpty(gitBranch)) {
     var gitPill = new Border {
      CornerRadius = new CornerRadius(6),
      Padding = new Thickness(7, 2, 7, 2),
      Margin = new Thickness(6, 0, 0, 0),
      VerticalAlignment = VerticalAlignment.Center
     };
     gitPill.SetResourceReference(Border.BackgroundProperty, "Selected");
     var gitTxt = Theme.Text("git: " + gitBranch, 11.5, "SelectedInk");
     gitTxt.FontFamily = Theme.MonoFont;
     gitPill.Child = gitTxt;
     titleRow.Children.Add(gitPill);
    }

    info.Children.Add(titleRow);

    var pathText = new TextBlock {
     Text = dir,
     FontFamily = Theme.MonoFont,
     FontSize = 12,
     Margin = new Thickness(0, 6, 0, 0),
     TextTrimming = TextTrimming.CharacterEllipsis
    };
    pathText.SetResourceReference(TextBlock.ForegroundProperty, available ? "Muted" : "ToneRed");
    info.Children.Add(pathText);

    if (!available) {
     var warn = Theme.Text(I18n.T("proj.dirMissing"), 11.5, "ToneRed");
     warn.Margin = new Thickness(0, 3, 0, 0);
     info.Children.Add(warn);
    }

    var actionLinks = Theme.Row(
     Theme.Btn(I18n.T("proj.copyId"), () => {
      try { Clipboard.SetText(id); Notice(I18n.T("proj.copiedId", id)); } catch {}
     }),
     Theme.Btn(I18n.T("proj.openDir"), () => {
      try { if (Directory.Exists(dir)) Process.Start(new ProcessStartInfo("explorer.exe", Data.Q(dir)) { UseShellExecute = true }); } catch {}
     }),
     Theme.Btn(I18n.T("proj.edit"), () => EditProject(p)),
     Theme.Btn(I18n.T("proj.remove"), () => RemoveProject(p))
    );
    actionLinks.Margin = new Thickness(0, 10, 0, 0);
    info.Children.Add(actionLinks);

    cardGrid.Children.Add(info);

    var rightCol = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(14, 0, 0, 0) };
    var capsule = new ModeCapsule(mode, async (newMode) => {
     await ChangeProjectMode(id, newMode);
    });
    rightCol.Children.Add(capsule);
    Grid.SetColumn(rightCol, 1);
    cardGrid.Children.Add(rightCol);

    var card = Theme.Card(cardGrid, 16);
    card.Margin = new Thickness(0, 0, 0, 10);
    projectsListPanel.Children.Add(card);
   }
  }

  async Task ChangeProjectMode(string id, string newMode) {
   bool failed = false;
   try {
    await Task.Run(() => Data.Api("/projects/" + Uri.EscapeDataString(id), "PUT", new { mode = newMode }));
    await RefreshBackendState();
    Notice(I18n.T("mode." + newMode + ".desc"));
   } catch (Exception ex) {
    failed = true;
    ShowError(ex);
   }
   if (failed) await RefreshBackendState();
  }

  async void AddProject() {
   var dlg = new ProjectDialog(null) { Owner = this };
   if (dlg.ShowDialog() != true) return;
   try {
    await Task.Run(() => Data.Api("/projects", "POST", dlg.ResultPayload));
    await RefreshBackendState();
   } catch (Exception ex) { ShowError(ex); }
  }

  async void EditProject(Dictionary<string, object> p) {
   var dlg = new ProjectDialog(p) { Owner = this };
   if (dlg.ShowDialog() != true) return;
   try {
    var id = Data.S(p, "id");
    await Task.Run(() => Data.Api("/projects/" + Uri.EscapeDataString(id), "PUT", new {
     name = dlg.ResultPayload["name"],
     directory = dlg.ResultPayload["directory"],
     mode = dlg.ResultPayload["mode"]
    }));
    await RefreshBackendState();
   } catch (Exception ex) { ShowError(ex); }
  }

  async void RemoveProject(Dictionary<string, object> p) {
   var id = Data.S(p, "id");
   var name = Data.S(p, "name");
   if (MessageBox.Show(this, I18n.T("proj.removeConfirm", name), I18n.T("proj.removeTitle"), MessageBoxButton.OKCancel) != MessageBoxResult.OK) return;
   try {
    await Task.Run(() => Data.Api("/projects/" + Uri.EscapeDataString(id), "DELETE"));
    await RefreshBackendState();
   } catch (Exception ex) { ShowError(ex); }
  }

  // ==================== Page 2: Secure Tunnel ====================
  void RenderTunnelPage() {
   var outer = new StackPanel();
   var form = new StackPanel();

   form.Children.Add(Theme.Text(I18n.T("tun.cardTitle"), 15.5, "Ink", true));
   var desc = Theme.Text(I18n.T("tun.cardDesc"), 12, "Muted");
   desc.Margin = new Thickness(0, 5, 0, 0);
   form.Children.Add(desc);

   tunnelIdBox = new TextBox { FontFamily = Theme.MonoFont, FontSize = 13 };
   var idRow = new Grid();
   idRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
   idRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
   idRow.Children.Add(tunnelIdBox);
   var copyIdBtn = Theme.Btn(I18n.T("tun.copyId"), () => {
    try {
     if (!string.IsNullOrWhiteSpace(tunnelIdBox.Text)) {
      Clipboard.SetText(tunnelIdBox.Text.Trim());
      Notice(I18n.T("tun.copiedTunnelId"));
     }
    } catch {}
   });
   copyIdBtn.Margin = new Thickness(8, 0, 0, 0);
   Grid.SetColumn(copyIdBtn, 1);
   idRow.Children.Add(copyIdBtn);
   Theme.Field(form, I18n.T("tun.id"), idRow);

   keyBox = new TextBox { FontFamily = Theme.MonoFont, FontSize = 13 };
   secretKey = "";
   keyBox.TextChanged += (s, e) => {
    if (updatingKey) return;
    updatingKey = true;
    var cur = keyBox.Text;
    if (cur == "") {
     secretKey = "";
    } else {
     int sel = keyBox.SelectionStart;
     foreach (var ch in e.Changes) {
      int offset = Math.Max(0, Math.Min(ch.Offset, secretKey.Length));
      if (ch.RemovedLength > 0 && offset < secretKey.Length) {
       int len = Math.Min(ch.RemovedLength, secretKey.Length - offset);
       secretKey = secretKey.Remove(offset, len);
      }
      if (ch.AddedLength > 0 && ch.Offset + ch.AddedLength <= cur.Length) {
       string added = cur.Substring(ch.Offset, ch.AddedLength).Replace("●", "");
       if (added.Length > 0) secretKey = secretKey.Insert(Math.Min(offset, secretKey.Length), added);
      }
     }
     keyBox.Text = new string('●', secretKey.Length);
     keyBox.SelectionStart = Math.Min(sel, keyBox.Text.Length);
    }
    updatingKey = false;
   };
   Theme.Field(form, I18n.T("tun.key"), keyBox);

   bool hasSaved = HasSavedTunnelState();
   keyHintText = Theme.Text(I18n.T(hasSaved ? "tun.keySavedHint" : "tun.keyNewHint"), 11.5, hasSaved ? "ToneGreen" : "Muted");
   keyHintText.Margin = new Thickness(0, 6, 0, 10);
   form.Children.Add(keyHintText);

   autoConnectBox = new CheckBox {
    Content = I18n.T("tun.auto"),
    IsChecked = autoConnect,
    Margin = new Thickness(0, 2, 0, 14)
   };
   autoConnectBox.Click += (s, e) => {
    autoConnect = autoConnectBox.IsChecked == true;
    Data.UpdateDesktopSettings(d => { d["autoConnect"] = autoConnect; });
   };
   form.Children.Add(autoConnectBox);

   tunnelConnectBtn = Theme.Btn(I18n.T("tun.connect"), async () => await ConnectTunnel(), true);
   tunnelDisconnectBtn = Theme.Btn(I18n.T("tun.disconnect"), () => DisconnectTunnel());
   tunnelClearBtn = Theme.Btn(I18n.T("tun.clearSecret"), ClearSavedTunnelState);
   var checkBtn = Theme.Btn(I18n.T("tun.checkReady"), async () => await PollTunnelReadiness(true));
   var probeBtn = Theme.Btn(I18n.T("tun.localTest"), RunLocalProbe);
   form.Children.Add(Theme.Row(tunnelConnectBtn, tunnelDisconnectBtn, tunnelClearBtn, checkBtn, probeBtn));

   outer.Children.Add(Theme.Card(form, 18));

   var statusStack = new StackPanel();
   tunnelStatusBanner = Theme.Text(I18n.T(tunnelStateKey), 13.5, "Ink", true);
   statusStack.Children.Add(tunnelStatusBanner);
   mcpObservedText = Theme.Text(
    string.IsNullOrEmpty(lastMcpCallAt) ? I18n.T("tun.mcpWaiting") : I18n.T("tun.mcpObserved", lastMcpCallAt),
    12, string.IsNullOrEmpty(lastMcpCallAt) ? "Muted" : "ToneGreen"
   );
   mcpObservedText.Margin = new Thickness(0, 4, 0, 0);
   statusStack.Children.Add(mcpObservedText);
   var statusCard = Theme.Card(statusStack, 14);
   statusCard.Margin = new Thickness(0, 12, 0, 12);
   outer.Children.Add(statusCard);

   var logTitle = Theme.Text(I18n.T("tun.logTitle"), 12, "Muted");
   logTitle.Margin = new Thickness(2, 0, 0, 6);
   outer.Children.Add(logTitle);

   tunnelLogBox = new TextBox {
    IsReadOnly = true,
    AcceptsReturn = true,
    TextWrapping = TextWrapping.Wrap,
    VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
    FontFamily = Theme.MonoFont,
    FontSize = 12,
    Height = 160,
    VerticalContentAlignment = VerticalAlignment.Top,
    Text = string.IsNullOrEmpty(tunnelLogText) ? I18n.T("tun.logEmpty") : tunnelLogText
   };
   outer.Children.Add(tunnelLogBox);

   var guide = new StackPanel();
   guide.Children.Add(Theme.Text(I18n.T("tun.guideTitle"), 14.5, "Ink", true));
   var gBody = Theme.Text(I18n.T("tun.guideBody"), 12, "Muted");
   gBody.Margin = new Thickness(0, 8, 0, 10);
   guide.Children.Add(gBody);
   guide.Children.Add(Theme.Btn(I18n.T("tun.openPlatform"), () => {
    try { Process.Start(new ProcessStartInfo("https://platform.openai.com/settings/organization/tunnels") { UseShellExecute = true }); } catch {}
   }));
   var guideCard = Theme.Card(guide, 16);
   guideCard.Margin = new Thickness(0, 12, 0, 8);
   outer.Children.Add(guideCard);

   contentHost.Children.Add(Theme.Scroll(outer));

   try {
    var saved = LoadSavedTunnelState();
    if (saved != null && !string.IsNullOrEmpty(saved.TunnelId)) tunnelIdBox.Text = saved.TunnelId;
    else {
     var d = Data.ReadDesktopSettings();
     var tid = Data.S(d, "tunnelId");
     if (!string.IsNullOrEmpty(tid)) tunnelIdBox.Text = tid;
    }
   } catch {}

   UpdateTunnelButtons();
  }

  // ==================== Page 3: Activity Log ====================
  void RenderActivityPage() {
   var outer = new Grid();
   outer.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
   outer.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

   var bar = new WrapPanel { Orientation = Orientation.Horizontal };
   actFilterCombo = new ComboBox { MinWidth = 140, Margin = new Thickness(0, 0, 8, 0) };
   actFilterCombo.Items.Add(new ComboBoxItem { Tag = "all", Content = I18n.T("act.filterAll") });
   actFilterCombo.Items.Add(new ComboBoxItem { Tag = "changes", Content = I18n.T("act.filterChanges") });
   actFilterCombo.Items.Add(new ComboBoxItem { Tag = "blocked", Content = I18n.T("act.filterBlocked") });
   actFilterCombo.SelectedIndex = 0;
   actFilterCombo.SelectionChanged += async (s, e) => await LoadActivity();
   bar.Children.Add(actFilterCombo);

   actProjectCombo = new ComboBox { MinWidth = 140, Margin = new Thickness(0, 0, 8, 0) };
   actProjectCombo.Items.Add(new ComboBoxItem { Tag = "", Content = I18n.T("act.projectAll") });
   foreach (var p in projects) {
    actProjectCombo.Items.Add(new ComboBoxItem { Tag = Data.S(p, "id"), Content = Data.S(p, "name") });
   }
   actProjectCombo.SelectedIndex = 0;
   actProjectCombo.SelectionChanged += async (s, e) => await LoadActivity();
   bar.Children.Add(actProjectCombo);

   bar.Children.Add(Theme.Btn(I18n.T("act.refresh"), async () => await LoadActivity()));
   bar.Children.Add(Theme.Btn(I18n.T("act.clear"), async () => {
    try { await Task.Run(() => Data.Api("/activity/clear", "POST")); await LoadActivity(); } catch (Exception ex) { ShowError(ex); }
   }));

   var topCard = Theme.Card(bar, 12);
   topCard.Margin = new Thickness(0, 0, 0, 12);
   outer.Children.Add(topCard);

   activityListPanel = new StackPanel();
   var scroll = Theme.Scroll(activityListPanel);
   Grid.SetRow(scroll, 1);
   outer.Children.Add(scroll);

   contentHost.Children.Add(outer);
   var _ = LoadActivity();
  }

  async Task LoadActivity() {
   if (activityListPanel == null || backendStopped) return;
   try {
    var filterItem = actFilterCombo != null ? actFilterCombo.SelectedItem as ComboBoxItem : null;
    var filterTag = filterItem != null ? (filterItem.Tag as string ?? "all") : "all";
    var projItem = actProjectCombo != null ? actProjectCombo.SelectedItem as ComboBoxItem : null;
    var projTag = projItem != null ? (projItem.Tag as string ?? "") : "";
    var q = "/activity?limit=120&filter=" + Uri.EscapeDataString(filterTag);
    if (!string.IsNullOrEmpty(projTag)) q += "&projectId=" + Uri.EscapeDataString(projTag);
    var res = await Task.Run(() => Data.Api(q));
    activityItems = Data.Arr(res["items"]).Select(Data.Obj).ToList();
    FillActivityCards();
   } catch {}
  }

  void FillActivityCards() {
   if (activityListPanel == null) return;
   activityListPanel.Children.Clear();
   if (activityItems.Count == 0) {
    activityListPanel.Children.Add(Theme.Card(Theme.Text(I18n.T("act.empty"), 13, "Muted"), 20));
    return;
   }
   foreach (var item in activityItems) {
    var status = Data.S(item, "status");
    var category = Data.S(item, "category");
    string badgeKey = status == "ok" ? "act.status.ok." + category : "act.status." + status;
    string badgeColor = status == "ok" ? (category == "write" ? "ToneBlue" : category == "exec" ? "ToneGreen" : "Muted") : (status == "blocked" ? "ToneAmber" : "ToneRed");

    var row = new Grid();
    row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(86) });
    row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
    row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

    var badge = Theme.Text(I18n.T(badgeKey), 12, badgeColor, true);
    badge.VerticalAlignment = VerticalAlignment.Center;
    row.Children.Add(badge);

    var mid = new StackPanel();
    mid.Children.Add(Theme.Text(Data.S(item, "projectName") + "  ·  " + Data.S(item, "tool"), 13, "Ink", true));
    var detail = Data.S(item, "target");
    if (status != "ok") detail = (string.IsNullOrEmpty(detail) ? "" : detail + " — ") + Data.S(item, "detail");
    if (!string.IsNullOrEmpty(detail)) {
     var detTxt = new TextBlock { Text = detail, FontFamily = Theme.MonoFont, FontSize = 11.5, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 3, 0, 0) };
     detTxt.SetResourceReference(TextBlock.ForegroundProperty, "Muted");
     mid.Children.Add(detTxt);
    }
    Grid.SetColumn(mid, 1);
    row.Children.Add(mid);

    var rightCol = new StackPanel {
     Orientation = Orientation.Horizontal,
     VerticalAlignment = VerticalAlignment.Center,
     Margin = new Thickness(12, 0, 0, 0)
    };

    bool hasDiff = Data.B(item, "hasDiff");
    if (hasDiff) {
     object statsObj;
     if (item.TryGetValue("stats", out statsObj) && statsObj is Dictionary<string, object>) {
      var st = (Dictionary<string, object>)statsObj;
      int added = 0, removed = 0;
      if (st.ContainsKey("added")) int.TryParse(Convert.ToString(st["added"]), out added);
      if (st.ContainsKey("removed")) int.TryParse(Convert.ToString(st["removed"]), out removed);
      if (added > 0 || removed > 0) {
       var statPill = new Border {
        CornerRadius = new CornerRadius(5),
        Padding = new Thickness(6, 2, 6, 2),
        Margin = new Thickness(0, 0, 8, 0),
        VerticalAlignment = VerticalAlignment.Center
       };
       statPill.SetResourceReference(Border.BackgroundProperty, "Inset");
       var stTxt = new TextBlock {
        Text = string.Format("+{0} -{1}", added, removed),
        FontFamily = Theme.MonoFont,
        FontSize = 11,
        FontWeight = FontWeights.SemiBold
       };
       stTxt.SetResourceReference(TextBlock.ForegroundProperty, added >= removed ? "ToneGreen" : "ToneRed");
       statPill.Child = stTxt;
       rightCol.Children.Add(statPill);
      }
     }
     var viewLbl = Theme.Text(I18n.T("act.viewDiff"), 11.5, "ToneBlue", true);
     viewLbl.VerticalAlignment = VerticalAlignment.Center;
     viewLbl.Margin = new Thickness(0, 0, 10, 0);
     rightCol.Children.Add(viewLbl);
    }

    var at = ActivityTimestamp.Format(Data.S(item, "at"), "yy-MM-dd\nHH:mm:ss", TimeZoneInfo.Local);
    var timeTxt = Theme.Text(at, 11.5, "Muted");
    timeTxt.TextAlignment = TextAlignment.Right;
    timeTxt.FontFamily = Theme.MonoFont;
    timeTxt.VerticalAlignment = VerticalAlignment.Center;
    rightCol.Children.Add(timeTxt);

    Grid.SetColumn(rightCol, 2);
    row.Children.Add(rightCol);

    var card = Theme.Card(row, 11);
    card.Margin = new Thickness(0, 0, 0, 6);
    if (hasDiff) {
     var actId = Data.S(item, "id");
     card.Cursor = Cursors.Hand;
     card.MouseEnter += (s, e) => card.SetResourceReference(Border.BorderBrushProperty, "Focus");
     card.MouseLeave += (s, e) => card.SetResourceReference(Border.BorderBrushProperty, "Line");
     card.MouseLeftButtonUp += async (s, e) => await OpenActivityDetail(actId);
    }
    activityListPanel.Children.Add(card);
   }
  }

  async Task OpenActivityDetail(string id) {
   if (string.IsNullOrEmpty(id)) return;
   try {
    var res = await Task.Run(() => Data.Api("/activity/" + Uri.EscapeDataString(id)));
    var item = Data.Obj(res["item"]);
    var dlg = new ActivityDiffDialog(item, Notice) { Owner = this };
    dlg.ShowDialog();
   } catch (Exception ex) { ShowError(ex); }
  }

  // ==================== Backend Lifecycle ====================
  static bool BackendListening() {
   using (var s = new System.Net.Sockets.TcpClient()) {
    try {
     var u = new Uri(Data.Backend);
     var ar = s.BeginConnect(u.Host, u.Port, null, null);
     if (!ar.AsyncWaitHandle.WaitOne(1200)) return false;
     s.EndConnect(ar);
     return true;
    } catch { return false; }
   }
  }

  static bool IsWebCodexHealth(Dictionary<string, object> health) {
   return health != null && Data.B(health, "ok") && Data.S(health, "service") == "web-codex";
  }

  async Task EnsureBackend() {
   Dictionary<string, object> health = null;
   try { health = await Task.Run(() => Data.Api("/health")); } catch {}
   if (IsWebCodexHealth(health)) return;

   if (await Task.Run(() => BackendListening())) {
    throw new Exception(I18n.IsZh
     ? "端口 4317 已被其他程序占用，请先退出占用程序后重试。"
     : "Port 4317 is already in use by another process. Please close it first.");
   }

   nodeExe = await Task.Run(() => Data.Node());
   var start = new ProcessStartInfo(nodeExe, Data.Q(Path.Combine(Data.Root, "server.mjs"))) {
    WorkingDirectory = Data.Root,
    UseShellExecute = false,
    CreateNoWindow = true,
    RedirectStandardError = true,
    StandardErrorEncoding = Encoding.UTF8
   };
   var proc = Process.Start(start);
   if (proc != null) {
    var errTail = new StringBuilder();
    var reader = proc.StandardError;
    var _ = Task.Run(async () => {
     try {
      string line;
      while ((line = await reader.ReadLineAsync()) != null) {
       lock (errTail) {
        if (errTail.Length > 3000) errTail.Remove(0, errTail.Length - 1500);
        errTail.AppendLine(line);
       }
      }
     } catch {}
    });
    try {
     for (int i = 0; i < 40; i++) {
      await Task.Delay(200);
      try { if (IsWebCodexHealth(await Task.Run(() => Data.Api("/health")))) return; } catch {}
      if (proc.HasExited) {
       string d;
       lock (errTail) { d = errTail.ToString().Trim(); }
       throw new Exception("Backend exited (" + proc.ExitCode + "): " + d);
      }
     }
    } finally { proc.Dispose(); }
   }
   throw new Exception("Backend failed to respond within 8 seconds.");
  }

  async Task StartBackendAndAutoConnect() {
   backendChanging = true;
   backendToggleBtn.IsEnabled = false;
   try {
    await EnsureBackend();
    backendStopped = false;
    backendToggleBtn.Content = I18n.T("svc.stopBtn");
    svcStatusText.Text = I18n.T("svc.online");
    await RefreshBackendState();
    await TryAutoConnectTunnel();
   } catch (Exception ex) {
    backendStopped = true;
    backendToggleBtn.Content = I18n.T("svc.startBtn");
    svcStatusText.Text = I18n.T("svc.offline");
    ShowError(ex);
   } finally {
    backendChanging = false;
    backendToggleBtn.IsEnabled = true;
    UpdateTunnelButtons();
   }
  }

  async Task RefreshBackendState() {
   if (refreshing || backendStopped || backendChanging || quitting) return;
   refreshing = true;
   try {
    var state = await Task.Run(() => Data.Api("/state"));
    globalWriteEnabled = Data.B(state, "globalWriteEnabled");
    lastMcpCallAt = Data.S(state, "lastMcpCallAt");
    var nextProjects = Data.Arr(state["projects"]).Select(Data.Obj).ToList();
    string prevJson = Data.Json().Serialize(projects);
    string nextJson = Data.Json().Serialize(nextProjects);
    projects = nextProjects;
    svcStatusText.Text = I18n.T("svc.online");
    if (page == 0 && (prevJson != nextJson || (projectsListPanel != null && projectsListPanel.Children.Count == 0))) {
     FillProjectCards();
    }
    if (page == 1 && mcpObservedText != null) {
     mcpObservedText.Text = string.IsNullOrEmpty(lastMcpCallAt) ? I18n.T("tun.mcpWaiting") : I18n.T("tun.mcpObserved", lastMcpCallAt);
     mcpObservedText.SetResourceReference(TextBlock.ForegroundProperty, string.IsNullOrEmpty(lastMcpCallAt) ? "Muted" : "ToneGreen");
    }
   } catch {
    if (!backendStopped && !backendChanging) svcStatusText.Text = I18n.T("svc.offline");
   } finally { refreshing = false; }
  }

  async void ToggleBackend() {
   if (backendChanging || quitting || tunnelBusy) return;
   if (backendStopped) {
    await StartBackendAndAutoConnect();
    return;
   }
   backendChanging = true;
   backendToggleBtn.IsEnabled = false;
   try {
    DisconnectTunnel(true);
    try { await Task.Run(() => Data.Api("/shutdown", "POST")); } catch {}
    for (int i = 0; i < 20; i++) {
     if (!await Task.Run(() => BackendListening())) break;
     await Task.Delay(150);
    }
    backendStopped = true;
    backendToggleBtn.Content = I18n.T("svc.startBtn");
    svcStatusText.Text = I18n.T("svc.stopped");
   } finally {
    backendChanging = false;
    backendToggleBtn.IsEnabled = true;
    UpdateTunnelButtons();
   }
  }

  async void ExitApp() {
   if (quitting) return;
   if (MessageBox.Show(this, I18n.T("err.exitConfirm"), "web-codex", MessageBoxButton.OKCancel) != MessageBoxResult.OK) return;
   quitting = true;
   pollTimer.Stop();
   try {
    DisconnectTunnel(true);
    if (!backendStopped) {
     try { await Task.Run(() => Data.Api("/shutdown", "POST")); } catch {}
    }
    tray.Visible = false;
    tray.Dispose();
    Close();
   } catch {
    quitting = false;
    pollTimer.Start();
   }
  }

  // ==================== Tunnel + DPAPI Vault ====================
  bool HasSavedTunnelState() {
   try {
    var d = Data.ReadDesktopSettings();
    return !string.IsNullOrWhiteSpace(Data.S(d, "protectedTunnelState"));
   } catch { return false; }
  }

  TunnelState LoadSavedTunnelState() {
   try {
    var d = Data.ReadDesktopSettings();
    var enc = Data.S(d, "protectedTunnelState");
    return string.IsNullOrWhiteSpace(enc) ? null : TunnelVault.DecryptState(enc);
   } catch { return null; }
  }

  void PersistConnectedTunnelState() {
   if (string.IsNullOrEmpty(pendingSecret) || string.IsNullOrEmpty(pendingTunnelId)) return;
   var state = new TunnelState {
    TunnelId = pendingTunnelId,
    ApiKey = pendingSecret,
    AutoConnect = autoConnect,
    VerifiedAt = DateTime.UtcNow.ToString("o")
   };
   var cipher = TunnelVault.EncryptState(state);
   Data.UpdateDesktopSettings(d => {
    d["tunnelId"] = pendingTunnelId;
    d["autoConnect"] = autoConnect;
    d["protectedTunnelState"] = cipher;
   });
   pendingSecret = "";
   pendingTunnelId = "";
   if (keyHintText != null) {
    keyHintText.Text = I18n.T("tun.keySavedHint");
    keyHintText.SetResourceReference(TextBlock.ForegroundProperty, "ToneGreen");
   }
   Notice(I18n.T("tun.savedNotice"));
   UpdateTunnelButtons();
  }

  void ClearSavedTunnelState() {
   pendingSecret = "";
   pendingTunnelId = "";
   secretKey = "";
   if (keyBox != null) keyBox.Clear();
   autoConnect = false;
   if (autoConnectBox != null) autoConnectBox.IsChecked = false;
   Data.UpdateDesktopSettings(d => {
    d.Remove("protectedTunnelState");
    d["autoConnect"] = false;
   });
   if (keyHintText != null) {
    keyHintText.Text = I18n.T("tun.keyNewHint");
    keyHintText.SetResourceReference(TextBlock.ForegroundProperty, "Muted");
   }
   UpdateTunnelButtons();
   Notice(I18n.T("tun.clearedSecret"));
  }

  async Task TryAutoConnectTunnel() {
   var d = Data.ReadDesktopSettings();
   bool shouldAuto = d.ContainsKey("autoConnect") ? Data.B(d, "autoConnect") : true;
   autoConnect = shouldAuto;
   if (!shouldAuto) return;
   var saved = LoadSavedTunnelState();
   if (saved == null || string.IsNullOrEmpty(saved.TunnelId) || string.IsNullOrEmpty(saved.ApiKey)) return;
   await PollTunnelReadiness();
   if (lastTunnelReady) return;
   await ConnectTunnelInternal(saved.TunnelId, saved.ApiKey);
  }

  async Task ReconnectTunnelFromTray() {
   if (backendStopped) await StartBackendAndAutoConnect();
   else {
    DisconnectTunnel();
    await TryAutoConnectTunnel();
   }
  }

  bool TunnelRunning() { try { return tunnelProc != null && !tunnelProc.HasExited; } catch { return false; } }

  void SetTunnelStateKey(string key) {
   tunnelStateKey = key;
   if (tunStatusBadge != null) tunStatusBadge.Text = I18n.T(key);
   if (tunnelStatusBanner != null) tunnelStatusBanner.Text = I18n.T(key);
   UpdateTunnelButtons();
  }

  void UpdateTunnelButtons() {
   bool running = TunnelRunning();
   if (tunnelConnectBtn != null) {
    tunnelConnectBtn.IsEnabled = !backendStopped && !backendChanging && !tunnelBusy && !running && !lastTunnelReady;
    tunnelConnectBtn.Content = tunnelBusy ? I18n.T("tun.connecting") : (running || lastTunnelReady) ? I18n.T("tun.connected") : I18n.T("tun.connect");
   }
   if (tunnelDisconnectBtn != null) tunnelDisconnectBtn.IsEnabled = running && !tunnelBusy;
   if (tunnelClearBtn != null) tunnelClearBtn.IsEnabled = HasSavedTunnelState() && !tunnelBusy;
  }

  void AppendTunnelLog(string text) {
   if (!Dispatcher.CheckAccess()) { Dispatcher.BeginInvoke(new Action<string>(AppendTunnelLog), text); return; }
   if (string.IsNullOrWhiteSpace(text)) return;
   tunnelLogText = text.TrimEnd() + Environment.NewLine + tunnelLogText;
   if (tunnelLogText.Length > 50000) tunnelLogText = tunnelLogText.Substring(0, 50000);
   if (tunnelLogBox != null) tunnelLogBox.Text = tunnelLogText;
  }

  Process SpawnTunnelCli(string args, string secret) {
   var p = new Process {
    StartInfo = new ProcessStartInfo(tunnelClient, args) {
     UseShellExecute = false,
     CreateNoWindow = true,
     WorkingDirectory = Data.Root,
     RedirectStandardOutput = true,
     RedirectStandardError = true,
     StandardOutputEncoding = Encoding.UTF8,
     StandardErrorEncoding = Encoding.UTF8
    }
   };
   p.StartInfo.EnvironmentVariables["CONTROL_PLANE_API_KEY"] = secret;
   p.StartInfo.EnvironmentVariables.Remove("OPENAI_API_KEY");
   p.StartInfo.EnvironmentVariables.Remove("OPENAI_ADMIN_KEY");
   p.OutputDataReceived += (s, e) => { if (e.Data != null) AppendTunnelLog(Data.SafeLog(e.Data, secret)); };
   p.ErrorDataReceived += (s, e) => { if (e.Data != null) AppendTunnelLog(Data.SafeLog(e.Data, secret)); };
   p.Start();
   p.BeginOutputReadLine();
   p.BeginErrorReadLine();
   return p;
  }

  async Task WaitTunnelCli(Process proc) {
   using (proc) {
    bool exited = await Task.Run(() => proc.WaitForExit(60000));
    if (!exited) {
     try {
      using (var k = Process.Start(new ProcessStartInfo("taskkill.exe", "/PID " + proc.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true })) {
       if (k != null) await Task.Run(() => k.WaitForExit());
      }
     } catch {}
     throw new Exception("Tunnel command timed out after 60s.");
    }
    proc.WaitForExit();
    if (proc.ExitCode != 0) throw new Exception("Tunnel CLI exited with code " + proc.ExitCode);
   }
  }

  async Task ConnectTunnel() {
   string id = tunnelIdBox != null ? tunnelIdBox.Text.Trim() : "";
   string key = secretKey;
   if (string.IsNullOrEmpty(key)) {
    var saved = LoadSavedTunnelState();
    if (saved != null) {
     if (string.IsNullOrEmpty(id)) id = saved.TunnelId;
     key = saved.ApiKey;
    }
   }
   await ConnectTunnelInternal(id, key);
  }

  async Task ConnectTunnelInternal(string id, string secret) {
   if (tunnelBusy || TunnelRunning()) return;
   if (!Regex.IsMatch(id ?? "", @"^tunnel_[a-zA-Z0-9_-]+$") || string.IsNullOrWhiteSpace(secret)) {
    Notice(I18n.T("err.invalidTunnel"));
    if (page == 1) MessageBox.Show(this, I18n.T("err.invalidTunnel"), "web-codex");
    return;
   }
   tunnelBusy = true;
   UpdateTunnelButtons();
   if (keyBox != null) keyBox.Clear();
   secretKey = "";
   pendingTunnelId = id;
   pendingSecret = secret;
   try {
    SetTunnelStateKey("tun.badge.connecting");
    if (nodeExe == null) nodeExe = await Task.Run(() => Data.Node());
    var profileDir = Path.Combine(Data.Root, "tunnel", "profiles");
    Directory.CreateDirectory(profileDir);
    var cmd = Data.Q(nodeExe.Replace('\\', '/')) + " " + Data.Q(Path.Combine(Data.Root, "tunnel", "mcp-server.mjs").Replace('\\', '/'));
    var flags = " --profile web-codex --profile-dir " + Data.Q(profileDir);

    var init = SpawnTunnelCli("init --sample sample_mcp_stdio_local" + flags + " --tunnel-id " + id + " --mcp-command " + Data.Q(cmd) + " --control-plane-api-key-ref env:CONTROL_PLANE_API_KEY --health-listen-addr 127.0.0.1:4318 --force", secret);
    await WaitTunnelCli(init);

    var doctor = SpawnTunnelCli("doctor" + flags + " --explain", secret);
    await WaitTunnelCli(doctor);

    tunnelProc = SpawnTunnelCli("run" + flags, secret);
    await PollTunnelReadiness(false, true);
   } catch (Exception ex) {
    pendingSecret = "";
    pendingTunnelId = "";
    SetTunnelStateKey("tun.badge.failed");
    AppendTunnelLog(Data.SafeLog(ex.Message, secret));
   } finally {
    tunnelBusy = false;
    UpdateTunnelButtons();
   }
  }

  void DisconnectTunnel(bool force = false) {
   if (tunnelBusy && !force) return;
   try {
    if (tunnelProc != null && !tunnelProc.HasExited) {
     using (var k = Process.Start(new ProcessStartInfo("taskkill.exe", "/PID " + tunnelProc.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true })) {
      if (k != null) k.WaitForExit(5000);
     }
    }
    if (tunnelProc != null) tunnelProc.Dispose();
   } catch {}
   tunnelProc = null;
   lastTunnelReady = false;
   pendingSecret = "";
   pendingTunnelId = "";
   SetTunnelStateKey("tun.badge.none");
  }

  async Task PollTunnelReadiness(bool manual = false, bool ignoreBusy = false) {
   if (checkingTunnel || (!ignoreBusy && tunnelBusy)) return;
   checkingTunnel = true;
   try {
    bool ready = await Task.Run(() => {
     try {
      var req = (System.Net.HttpWebRequest)System.Net.WebRequest.Create("http://127.0.0.1:4318/readyz");
      req.Proxy = null;
      req.Timeout = 1200;
      using (var resp = (System.Net.HttpWebResponse)req.GetResponse()) {
       return resp.StatusCode == System.Net.HttpStatusCode.OK;
      }
     } catch { return false; }
    });
    bool owned = tunnelProc != null;
    bool running = TunnelRunning();
    lastTunnelReady = ready;

    if (ready && running) {
     PersistConnectedTunnelState();
     SetTunnelStateKey("tun.badge.ready");
    } else if (owned && !running) {
     int code = tunnelProc.ExitCode;
     tunnelProc.Dispose();
     tunnelProc = null;
     AppendTunnelLog("Tunnel exited with code " + code);
     SetTunnelStateKey("tun.badge.failed");
    } else if (running) {
     SetTunnelStateKey("tun.badge.connecting");
    } else if (ready) {
     SetTunnelStateKey("tun.badge.external");
    } else if (manual) {
     SetTunnelStateKey("tun.badge.none");
    }
   } finally { checkingTunnel = false; }
  }

  async void RunLocalProbe() {
   if (tunnelBusy) return;
   tunnelBusy = true;
   UpdateTunnelButtons();
   try {
    if (nodeExe == null) nodeExe = await Task.Run(() => Data.Node());
    var output = await Task.Run(() => Data.Run(nodeExe, Data.Q(Path.Combine(Data.Root, "tunnel", "test-local.mjs")), 30000));
    AppendTunnelLog(output);
    Notice(I18n.T("tun.localTestOk"));
   } catch (Exception ex) {
    AppendTunnelLog(ex.Message);
    Notice(I18n.T("tun.localTestFail"));
   } finally {
    tunnelBusy = false;
    UpdateTunnelButtons();
   }
  }
 }
}
