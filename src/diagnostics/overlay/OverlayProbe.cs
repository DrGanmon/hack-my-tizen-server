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
    // Diagnostic only: no app launching, source changes, input grab or persistence.
    private static int Main() {
        new Thread(()=>{Thread.Sleep(9000);Environment.Exit(124);}){IsBackground=true}.Start();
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
        var box=evas_object_rectangle_add(canvas);evas_object_color_set(box,0,65,100,235);evas_object_move(box,1320,80);evas_object_resize(box,520,140);evas_object_pass_events_set(box,1);evas_object_show(box);
        var label=evas_object_text_add(canvas);evas_object_text_font_set(label,"Sans",30);evas_object_text_text_set(label,"Overlay-Test: 5 Sekunden");evas_object_color_set(label,255,255,255,255);evas_object_move(label,1340,125);evas_object_pass_events_set(label,1);evas_object_show(label);
        evas_object_pass_events_set(win,1);evas_object_show(win);ecore_timer_add(5,QuitCallback,IntPtr.Zero);Console.WriteLine("OVERLAY_SHOWN");Console.Out.Flush();ecore_main_loop_begin();evas_object_hide(win);Console.WriteLine("OVERLAY_CLOSED");return 0;
    }
    private static int QuitMainLoop(IntPtr data){ecore_main_loop_quit();return 0;}
    private static void QuitMainLoopFromSignal(IntPtr data){ecore_main_loop_quit();}
}
