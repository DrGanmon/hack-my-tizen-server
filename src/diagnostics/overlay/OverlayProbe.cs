// Diagnostic EFL overlay for Tizen 6. EFL signatures adapted from
// chris-ritsen/samsung-tv-root, Unlicense (see licenses/ROOT-UNLICENSE).
using System;
using System.Runtime.InteropServices;
using System.Threading;
internal static class OverlayProbe {
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    private delegate int EcoreTaskCallback(IntPtr data);
    private static readonly EcoreTaskCallback QuitCallback = QuitMainLoop;
    [DllImport("libelementary.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern int elm_init(int argc, IntPtr argv);

    [DllImport("libelementary.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr elm_win_add(IntPtr parent, string name, int type);

    [DllImport("libelementary.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void elm_win_alpha_set(IntPtr window, int alpha);

    [DllImport("libelementary.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void elm_win_borderless_set(IntPtr window, int borderless);

    [DllImport("libelementary.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern int elm_win_aux_hint_add(IntPtr window, string hint, string value);

    [DllImport("libelementary.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void elm_win_layer_set(IntPtr window, int layer);

    [DllImport("libelementary.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void elm_win_input_rect_set(IntPtr window, int x, int y, int width, int height);

    [DllImport("libelementary.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void elm_win_prop_focus_skip_set(IntPtr window, int skip);

    [DllImport("libcapi-ui-efl-util.so.0", CallingConvention = CallingConvention.Cdecl)]
    private static extern int efl_util_set_notification_window_level(IntPtr window, int level);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr evas_object_evas_get(IntPtr obj);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr evas_object_rectangle_add(IntPtr evas);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr evas_object_text_add(IntPtr evas);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_text_font_set(IntPtr obj, string font, int size);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_text_text_set(IntPtr obj, string text);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_color_set(IntPtr obj, int red, int green, int blue, int alpha);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_pass_events_set(IntPtr obj, int passEvents);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_move(IntPtr obj, int x, int y);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_resize(IntPtr obj, int width, int height);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_show(IntPtr obj);

    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_hide(IntPtr obj);

    [DllImport("libecore.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr ecore_timer_add(double seconds, EcoreTaskCallback callback, IntPtr data);

    [DllImport("libecore.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void ecore_main_loop_begin();

    [DllImport("libecore.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void ecore_main_loop_quit();
    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr evas_object_polygon_add(IntPtr evas);
    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_polygon_point_add(IntPtr obj, int x, int y);
    [DllImport("libevas.so.1", CallingConvention = CallingConvention.Cdecl)]
    private static extern void evas_object_polygon_points_clear(IntPtr obj);
    private static readonly EcoreTaskCallback AnimateCallback = Animate;
    // --logo: borderless, text-free assistant indicator (HA-like house symbol in HA blue with pulsing waves),
    // bottom right, 6 s, ~30 fps. Evas colours are premultiplied, so RGB is scaled by alpha.
    const int LogoX=1770,LogoY=930,LogoSize=46;
    static IntPtr[] waves=new IntPtr[3];static System.Diagnostics.Stopwatch animClock;static int frames;
    static void House(IntPtr poly,double scale){
        evas_object_polygon_points_clear(poly);int s=(int)(LogoSize*scale);
        foreach(var (x,y) in new[]{(0,-s),(s,-s/8),(s,s),(-s,s),(-s,-s/8)})evas_object_polygon_point_add(poly,LogoX+x,LogoY+y);
    }
    static void Color(IntPtr obj,int r,int g,int b,int a){evas_object_color_set(obj,r*a/255,g*a/255,b*a/255,a);}
    static IntPtr Poly(IntPtr canvas){var o=evas_object_polygon_add(canvas);evas_object_pass_events_set(o,1);evas_object_show(o);return o;}
    static IntPtr Rect(IntPtr canvas,int x,int y,int w,int h){var o=evas_object_rectangle_add(canvas);Color(o,255,255,255,255);evas_object_move(o,x,y);evas_object_resize(o,w,h);evas_object_pass_events_set(o,1);evas_object_show(o);return o;}
    static void DrawLogo(IntPtr canvas){
        for(int i=0;i<waves.Length;i++)waves[i]=Poly(canvas);
        var house=Poly(canvas);House(house,1.0);Color(house,24,188,242,255);
        // White "circuit": stem with a node and two side branches, like the assistant symbol.
        Rect(canvas,LogoX-3,LogoY-8,6,LogoSize+8);Rect(canvas,LogoX-9,LogoY-14,18,18);
        Rect(canvas,LogoX-22,LogoY+4,6,20);Rect(canvas,LogoX+16,LogoY+10,6,14);Rect(canvas,LogoX-22,LogoY+20,22,5);Rect(canvas,LogoX,LogoY+24,22,5);
        animClock=System.Diagnostics.Stopwatch.StartNew();Animate(IntPtr.Zero);ecore_timer_add(1.0/30,AnimateCallback,IntPtr.Zero);
    }
    private static int Animate(IntPtr data){
        double t=animClock.Elapsed.TotalSeconds;frames++;
        for(int i=0;i<waves.Length;i++){double phase=(t*0.8+i/3.0)%1.0;House(waves[i],1.15+phase*1.3);Color(waves[i],24,188,242,(int)(150*(1-phase)));}
        return 1;
    }
    // --states: cycles the AssistantIcon states (listening, thinking, answering, error), 3 s each.
    static AssistantIcon icon;static readonly EcoreTaskCallback StatesCallback=StatesTick;static AssistantIcon.State lastState=AssistantIcon.State.Hidden;
    static readonly AssistantIcon.State[] Sequence={AssistantIcon.State.Listening,AssistantIcon.State.Thinking,AssistantIcon.State.Answering,AssistantIcon.State.Error};
    private static int StatesTick(IntPtr data){
        double t=animClock.Elapsed.TotalSeconds;frames++;var next=Sequence[Math.Min(Sequence.Length-1,(int)(t/3))];
        if(next!=lastState){icon.Set(next,t);lastState=next;Console.WriteLine("STATE "+next+" at_s="+t.ToString("0.0",System.Globalization.CultureInfo.InvariantCulture));Console.Out.Flush();}else icon.Tick(t);
        return 1;
    }
    // Diagnostic only: no app launching, source changes, input grab or persistence.
    private static int Main(string[] args) {
        bool logo=args.Length==1&&args[0]=="--logo",states=args.Length==1&&args[0]=="--states";
        new Thread(()=>{Thread.Sleep(states?16000:logo?12000:9000);Environment.Exit(124);}){IsBackground=true}.Start();
        foreach(var item in new[]{new[]{"libelementary.so.1","elm_win_prop_focus_skip_set","elm_win_input_rect_set"},new[]{"libcapi-ui-efl-util.so.0","efl_util_set_notification_window_level"}}){
            IntPtr lib;if(!NativeLibrary.TryLoad(item[0],out lib)){Console.WriteLine("MISSING_LIBRARY "+item[0]);return 2;}
            for(int i=1;i<item.Length;i++){IntPtr symbol;if(!NativeLibrary.TryGetExport(lib,item[i],out symbol)){Console.WriteLine("MISSING_SYMBOL "+item[i]);return 2;}}
        }
        Environment.SetEnvironmentVariable("XDG_RUNTIME_DIR","/run/user/5001");
        Environment.SetEnvironmentVariable("WAYLAND_DISPLAY","wayland-0");
        Environment.SetEnvironmentVariable("ELM_PROFILE","tv");
        Environment.SetEnvironmentVariable("ELM_DISPLAY","wl");
        Environment.SetEnvironmentVariable("ELM_ENGINE","wayland_shm");
        Environment.SetEnvironmentVariable("ECORE_EVAS_ENGINE","wayland_shm");
        Environment.SetEnvironmentVariable("EVAS_WAYLAND_SHM_DISABLE_DMABUF","1");
        Console.WriteLine("INIT "+elm_init(0,IntPtr.Zero));Console.Out.Flush();
        var win=elm_win_add(IntPtr.Zero,"hypertizen-overlay-test",12);if(win==IntPtr.Zero){Console.WriteLine("NO_WINDOW");return 3;}
        elm_win_alpha_set(win,1);elm_win_borderless_set(win,1);elm_win_prop_focus_skip_set(win,1);
        elm_win_input_rect_set(win,0,0,0,0);elm_win_aux_hint_add(win,"wm.comp.win.effect.enable","0");
        int level=efl_util_set_notification_window_level(win,40);Console.WriteLine("NOTIFICATION_RESULT "+level);
        if(level!=0){evas_object_hide(win);return 4;}
        elm_win_layer_set(win,900);evas_object_move(win,0,0);evas_object_resize(win,1920,1080);
        var canvas=evas_object_evas_get(win);if(canvas==IntPtr.Zero)return 5;
        if(states){
            icon=new AssistantIcon(canvas,1770,930,46);animClock=System.Diagnostics.Stopwatch.StartNew();StatesTick(IntPtr.Zero);ecore_timer_add(1.0/30,StatesCallback,IntPtr.Zero);
            evas_object_pass_events_set(win,1);evas_object_show(win);ecore_timer_add(12,QuitCallback,IntPtr.Zero);Console.WriteLine("STATES_SHOWN");Console.Out.Flush();ecore_main_loop_begin();evas_object_hide(win);
            Console.WriteLine("STATES_CLOSED frames="+frames+" seconds="+animClock.Elapsed.TotalSeconds.ToString("0.0",System.Globalization.CultureInfo.InvariantCulture));return 0;
        }
        if(logo){DrawLogo(canvas);evas_object_pass_events_set(win,1);evas_object_show(win);ecore_timer_add(6,QuitCallback,IntPtr.Zero);Console.WriteLine("LOGO_SHOWN");Console.Out.Flush();ecore_main_loop_begin();evas_object_hide(win);Console.WriteLine("LOGO_CLOSED frames="+frames+" seconds="+animClock.Elapsed.TotalSeconds.ToString("0.0",System.Globalization.CultureInfo.InvariantCulture));return 0;}
        var box=evas_object_rectangle_add(canvas);evas_object_color_set(box,0,65,100,235);evas_object_move(box,1320,80);evas_object_resize(box,520,140);evas_object_pass_events_set(box,1);evas_object_show(box);
        var label=evas_object_text_add(canvas);evas_object_text_font_set(label,"Sans",30);evas_object_text_text_set(label,"Overlay-Test: 5 Sekunden");evas_object_color_set(label,255,255,255,255);evas_object_move(label,1340,125);evas_object_pass_events_set(label,1);evas_object_show(label);
        evas_object_pass_events_set(win,1);evas_object_show(win);ecore_timer_add(5,QuitCallback,IntPtr.Zero);Console.WriteLine("OVERLAY_SHOWN");Console.Out.Flush();ecore_main_loop_begin();evas_object_hide(win);Console.WriteLine("OVERLAY_CLOSED");return 0;
    }
    private static int QuitMainLoop(IntPtr data){ecore_main_loop_quit();return 0;}
    private static void QuitMainLoopFromSignal(IntPtr data){ecore_main_loop_quit();}
}
