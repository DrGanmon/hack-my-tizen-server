using System;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
// Picture panel of the overlay core (e.g. the doorbell camera): a card top right with header (logo, title,
// subtitle) above a live MJPEG picture that keeps its aspect ratio within 640x560. One panel at a time; a new
// panel or "hide" replaces it, otherwise it closes after its time. Frames only live in RAM, at most 10 per second.
static class OverlayPanel {
 const string Lib="libevas.so.1";
 [DllImport(Lib)] static extern IntPtr evas_object_evas_get(IntPtr obj);
 [DllImport(Lib)] static extern IntPtr evas_object_image_filled_add(IntPtr evas);
 [DllImport(Lib)] static extern void evas_object_image_memfile_set(IntPtr obj,byte[] data,int size,string format,string key);
 [DllImport(Lib)] static extern int evas_object_image_load_error_get(IntPtr obj);
 [DllImport(Lib)] static extern void evas_object_image_size_get(IntPtr obj,out int w,out int h);
 [DllImport(Lib)] static extern void evas_object_image_size_set(IntPtr obj,int w,int h);
 [DllImport(Lib)] static extern void evas_object_image_alpha_set(IntPtr obj,byte alpha);
 [DllImport(Lib)] static extern void evas_object_image_data_copy_set(IntPtr obj,uint[] data);
 [DllImport(Lib)] static extern void evas_object_image_data_update_add(IntPtr obj,int x,int y,int w,int h);
 [DllImport(Lib)] static extern IntPtr evas_object_text_add(IntPtr evas);
 [DllImport(Lib)] static extern void evas_object_text_font_set(IntPtr obj,string font,int size);
 [DllImport(Lib)] static extern void evas_object_text_text_set(IntPtr obj,string text);
 [DllImport(Lib)] static extern void evas_object_color_set(IntPtr obj,int r,int g,int b,int a);
 [DllImport(Lib)] static extern void evas_object_move(IntPtr obj,int x,int y);
 [DllImport(Lib)] static extern void evas_object_resize(IntPtr obj,int w,int h);
 [DllImport(Lib)] static extern void evas_object_show(IntPtr obj);
 [DllImport(Lib)] static extern void evas_object_hide(IntPtr obj);
 [DllImport(Lib)] static extern void evas_object_pass_events_set(IntPtr obj,int pass);
 const int Right=1770,Y=30,MaxW=640,MaxH=560,Header=96,Pad=12;
 // Lower edge of the visible panel card (0 when hidden); cards stack below it.
 public static int Bottom;
 public sealed class Request{public string Id,Title,Subtitle,Icon,Url,AuthType,User,Secret;public int Seconds;}
 static IntPtr frame,image,title,caption;static int laidW,laidH;static string accentIcon="bell";
 static CancellationTokenSource showing;static readonly object gate=new object();
 static readonly System.Collections.Generic.Dictionary<(int,int,string),uint[]> cardCache=new System.Collections.Generic.Dictionary<(int,int,string),uint[]>();
 static void EnsureObjects(){
  if(image!=IntPtr.Zero)return;var canvas=evas_object_evas_get(GuidedOverlay.Window);
  frame=evas_object_image_filled_add(canvas);evas_object_image_alpha_set(frame,1);evas_object_pass_events_set(frame,1);
  image=evas_object_image_filled_add(canvas);evas_object_pass_events_set(image,1);
  title=evas_object_text_add(canvas);evas_object_text_font_set(title,"Sans:style=Bold",30);evas_object_color_set(title,255,255,255,255);evas_object_pass_events_set(title,1);
  caption=evas_object_text_add(canvas);evas_object_text_font_set(caption,"Sans",22);evas_object_color_set(caption,200,200,200,255);evas_object_pass_events_set(caption,1);
 }
 public static (int w,int h) Fit(int iw,int ih){double scale=Math.Min((double)MaxW/iw,(double)MaxH/ih);return ((int)(iw*scale),(int)(ih*scale));}
 static (int cw,int ch) CardSize(int w,int h)=>(w+2*Pad+2*CardArt.Margin,Header+h+Pad+2*CardArt.Margin);
 public static uint[] CardPixels(int w,int h,string icon){var (cw,ch)=CardSize(w,h);lock(cardCache){if(cardCache.TryGetValue((cw,ch,icon),out var p))return p;}
  var accent=OverlayCards.Accents.TryGetValue(icon,out var a)?a:OverlayCards.Accents["info"];var px=CardArt.Card(cw,ch,accent,true,Header/2f);lock(cardCache)cardCache[(cw,ch,icon)]=px;return px;}
 static void Layout(){
  evas_object_image_size_get(image,out int iw,out int ih);if(iw<=0||ih<=0||iw==laidW&&ih==laidH)return;laidW=iw;laidH=ih;
  var (w,h)=Fit(iw,ih);var (cw,ch)=CardSize(w,h);int bx=Right-(w+2*Pad),by=Y;string icon=accentIcon;
  evas_object_move(image,bx+Pad,by+Header);evas_object_resize(image,w,h);
  evas_object_move(frame,bx-CardArt.Margin,by-CardArt.Margin);evas_object_resize(frame,cw,ch);
  evas_object_move(title,bx+124,by+16);evas_object_move(caption,bx+124,by+56);Bottom=by+Header+h+Pad;OverlayCards.Restack();
  Task.Run(()=>{var px=CardPixels(w,h,icon);GuidedOverlay.Invoke(()=>{if(laidW!=iw||laidH!=ih)return;evas_object_image_size_set(frame,cw,ch);evas_object_image_data_copy_set(frame,px);evas_object_image_data_update_add(frame,0,0,cw,ch);evas_object_show(frame);});});
 }
 public static void Hide(string id=null){lock(gate)showing?.Cancel();}
 public static void Show(Request r){
  CancellationTokenSource cts;lock(gate){showing?.Cancel();cts=showing=new CancellationTokenSource(r.Seconds*1000);}
  Task.Run(async()=>{
   int shown=0;bool busy=false;long lastMs=-1000;var clock=System.Diagnostics.Stopwatch.StartNew();
   void Display(byte[] jpeg){
    long now=clock.ElapsedMilliseconds;if(Volatile.Read(ref busy)||now-lastMs<100||cts.IsCancellationRequested)return;Volatile.Write(ref busy,true);lastMs=now;
    GuidedOverlay.Invoke(()=>{
     try{EnsureObjects();if(accentIcon!=r.Icon){accentIcon=r.Icon;laidW=laidH=0;}evas_object_image_memfile_set(image,jpeg,jpeg.Length,null,null);
      if(evas_object_image_load_error_get(image)==0){Layout();evas_object_text_text_set(title,r.Title);evas_object_text_text_set(caption,r.Subtitle??"");evas_object_show(image);evas_object_show(title);evas_object_show(caption);shown++;}}
     finally{Volatile.Write(ref busy,false);}
    });
   }
   try{
    // Reconnect within the panel's time if the stream drops.
    while(!cts.IsCancellationRequested){
     try{await Mjpeg(r,Display,cts.Token);}
     catch(Exception e)when(!(e is OperationCanceledException)&&!cts.IsCancellationRequested){Console.WriteLine("PANEL_STREAM_ERROR "+e.GetType().Name+" "+e.Message);await Task.Delay(1000,cts.Token);}
    }
   }catch(OperationCanceledException){}
   finally{
    bool current;lock(gate){current=showing==cts;if(current)showing=null;}
    if(current)GuidedOverlay.Invoke(()=>{if(image!=IntPtr.Zero){laidW=laidH=0;Bottom=0;OverlayCards.Restack();evas_object_hide(image);evas_object_hide(frame);evas_object_hide(title);evas_object_hide(caption);}});
    Console.WriteLine("PANEL_SHOWN id="+r.Id+" frames="+shown+" fps="+(shown/Math.Max(1,clock.Elapsed.TotalSeconds)).ToString("0.0",System.Globalization.CultureInfo.InvariantCulture));
   }
  });
 }
 // MJPEG over HTTP with basic or bearer authentication; each JPEG (SOI..EOI) is handed over.
 static async Task Mjpeg(Request r,Action<byte[]> frame,CancellationToken cancel){
  using var http=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false}){Timeout=Timeout.InfiniteTimeSpan};
  if(r.AuthType=="basic")http.DefaultRequestHeaders.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Basic",Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(r.User+":"+r.Secret)));
  else if(r.AuthType=="bearer")http.DefaultRequestHeaders.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",r.Secret);
  using var connect=CancellationTokenSource.CreateLinkedTokenSource(cancel);connect.CancelAfter(10000);
  using var response=await http.GetAsync(r.Url,HttpCompletionOption.ResponseHeadersRead,connect.Token);response.EnsureSuccessStatusCode();
  using var stream=await response.Content.ReadAsStreamAsync();await Frames(stream,frame,cancel);
 }
 public static async Task Frames(Stream stream,Action<byte[]> frame,CancellationToken cancel){
  var buffer=new byte[2<<20];int length=0;
  while(!cancel.IsCancellationRequested){
   int n=await stream.ReadAsync(buffer,length,buffer.Length-length,cancel);if(n==0)throw new IOException("MJPEG stream ended");length+=n;
   int start=Find(buffer,0,length,0xD8);
   while(start>=0){int end=Find(buffer,start+2,length,0xD9);if(end<0)break;var jpeg=new byte[end+2-start];Buffer.BlockCopy(buffer,start,jpeg,0,jpeg.Length);frame(jpeg);length-=end+2;Buffer.BlockCopy(buffer,end+2,buffer,0,length);start=Find(buffer,0,length,0xD8);}
   if(start<0){if(length>0){buffer[0]=buffer[length-1];length=1;}}else if(start>0){length-=start;Buffer.BlockCopy(buffer,start,buffer,0,length);}
   if(length==buffer.Length)length=0;
  }
 }
 static int Find(byte[] b,int from,int length,byte marker){for(int i=from;i+1<length;i++)if(b[i]==0xFF&&b[i+1]==marker)return i;return -1;}
}
