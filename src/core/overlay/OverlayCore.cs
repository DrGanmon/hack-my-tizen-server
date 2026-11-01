using System;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
// hack-my-tizen overlay core (docs/ARCHITECTURE.md): one overlay window for all plugins. Started and supervised by
// the server; registers with its process token, sends heartbeats and long-polls the overlay commands the server
// accepted from plugins (assistant symbol state, info cards, picture panels).
static class OverlayCore {
 static string server,token;static readonly HttpClient http=new HttpClient(new HttpClientHandler{UseProxy=false}){Timeout=TimeSpan.FromSeconds(40)};
 static async Task<JsonElement> Call(HttpMethod method,string path,object body=null){
  using var req=new HttpRequestMessage(method,server+path);req.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",token);
  if(body!=null)req.Content=new StringContent(JsonSerializer.Serialize(body),Encoding.UTF8,"application/json");
  using var r=await http.SendAsync(req);var text=await r.Content.ReadAsStringAsync();if(!r.IsSuccessStatusCode)throw new Exception("server "+(int)r.StatusCode+" "+text);
  return JsonDocument.Parse(text).RootElement.Clone();
 }
 static string S(JsonElement e,string k)=>e.TryGetProperty(k,out var v)&&v.ValueKind==JsonValueKind.String?v.GetString():null;
 static int I(JsonElement e,string k,int d)=>e.TryGetProperty(k,out var v)&&v.TryGetInt32(out int n)?n:d;
 // Applies one command; the server has validated it already, the overlay checks the essentials again.
 public static void Apply(string kind,JsonElement d){
  if(kind=="state"){var s=S(d,"state");if(Enum.TryParse<AssistantIcon.State>(s,true,out var st))GuidedOverlay.ShowState(st);}
  else if(kind=="card"){var t=S(d,"title");if(!string.IsNullOrEmpty(t))OverlayCards.Show(t,S(d,"text")??"",S(d,"icon")??"info",Math.Clamp(I(d,"seconds",8),3,60));}
  else if(kind=="panel"){
   if(d.TryGetProperty("hide",out var h)&&h.ValueKind==JsonValueKind.True){OverlayPanel.Hide(S(d,"id"));return;}
   if(!d.TryGetProperty("mjpeg",out var m))return;var auth=m.TryGetProperty("auth",out var a)?a:default;
   OverlayPanel.Show(new OverlayPanel.Request{Id=S(d,"id"),Title=S(d,"title")??"",Subtitle=S(d,"subtitle"),Icon=S(d,"icon")??"bell",Url=S(m,"url"),Seconds=Math.Clamp(I(d,"seconds",60),5,300),
    AuthType=auth.ValueKind==JsonValueKind.Object?S(auth,"type"):null,User=auth.ValueKind==JsonValueKind.Object?S(auth,"user"):null,Secret=auth.ValueKind==JsonValueKind.Object?S(auth,"secret"):null});
  }
 }
 static int Run(){
  server=Environment.GetEnvironmentVariable("HMT_SERVER")??"http://127.0.0.1:8097";
  // Token file as documented: $HMT_ROOT/secrets/<plugin>/.token-<process> (0600, written by the server at start).
  string root=Environment.GetEnvironmentVariable("HMT_ROOT")??throw new Exception("HMT_ROOT missing"),plugin=Environment.GetEnvironmentVariable("HMT_PLUGIN")??"overlay",process=Environment.GetEnvironmentVariable("HMT_PROCESS")??"overlay";
  token=File.ReadAllText(Path.Combine(root,"secrets",plugin,".token-"+process)).Trim();
  GuidedOverlay.Quiet=true;
  return GuidedOverlay.Run(_=>{
   var reg=Call(HttpMethod.Post,"/hmt/v1/register",new{pid=System.Diagnostics.Process.GetCurrentProcess().Id,version="1.0.0",capabilities=new[]{"state","card","panel"}}).GetAwaiter().GetResult();
   long since=reg.TryGetProperty("overlaySince",out var os)?os.GetInt64():0;Console.WriteLine("OVERLAY_CORE_REGISTERED since="+since);
   var beat=new Thread(()=>{while(true){Thread.Sleep(10000);try{Call(HttpMethod.Post,"/hmt/v1/heartbeat",new{status=new{panel=OverlayPanel.Bottom>0}}).GetAwaiter().GetResult();}catch(Exception e){Console.WriteLine("OVERLAY_HEARTBEAT_ERROR "+e.Message);}}}){IsBackground=true};beat.Start();
   int failures=0;
   while(true){
    try{
     var r=Call(HttpMethod.Get,"/hmt/v1/core/overlay/commands?since="+since+"&wait=25").GetAwaiter().GetResult();
     foreach(var c in r.GetProperty("commands").EnumerateArray()){since=Math.Max(since,c.GetProperty("seq").GetInt64());try{Apply(S(c,"kind"),c.GetProperty("data"));}catch(Exception e){Console.WriteLine("OVERLAY_COMMAND_ERROR "+e.GetType().Name+" "+e.Message);}}
     failures=0;
    }catch(Exception e){
     // Unauthorized means the server restarted this process's token; exit so the supervisor starts a fresh one.
     if(e.Message.StartsWith("server 401")){Console.WriteLine("OVERLAY_TOKEN_REVOKED");return 0;}
     // The server is gone for good (e.g. replaced while this process kept running): end; a live server starts a new one.
     failures++;Console.WriteLine("OVERLAY_POLL_ERROR "+e.Message);if(failures>=10){Console.WriteLine("OVERLAY_SERVER_LOST");return 0;}Thread.Sleep(Math.Min(30000,1000*failures));
    }
   }
  });
 }
 static void SelfTest(){
  var parts=new System.Collections.Generic.List<byte[]>();var data=new System.Collections.Generic.List<byte>();
  data.AddRange(Encoding.ASCII.GetBytes("--frame\r\n\r\n"));data.AddRange(new byte[]{0xFF,0xD8,1,0xFF,0x00,0xFF,0xD9});data.AddRange(Encoding.ASCII.GetBytes("\r\n--frame\r\n\r\n"));data.AddRange(new byte[]{0xFF,0xD8,2,0xFF,0xD9});
  try{OverlayPanel.Frames(new MemoryStream(data.ToArray()),parts.Add,CancellationToken.None).GetAwaiter().GetResult();}catch(IOException){}
  var (w,h)=OverlayPanel.Fit(640,853);bool ok=parts.Count==2&&parts[0].Length==7&&w==420&&h==560&&CardArt.Card(640,140,OverlayCards.Accents["info"]).Length==640*140;
  if(!ok)throw new Exception("overlay core selftest");Console.WriteLine("PASS overlay core: MJPEG frames, portrait fit 420x560, card art");
 }
 static int Main(string[] args){
  if(args.Length==1&&args[0]=="--selftest"){SelfTest();return 0;}
  // Design check on the computer: writes card art (info card, doorbell panel card) as raw ARGB files.
  if(args.Length==2&&args[0]=="--card-preview"){foreach(var (name,w,h,acc,ly) in new[]{("info",640,140,OverlayCards.Accents["info"],-1f),("unlock",640,140,OverlayCards.Accents["unlock"],-1f),("bell",472,696,OverlayCards.Accents["bell"],48f)}){var px=CardArt.Card(w,h,acc,true,ly);var b=new byte[px.Length*4];Buffer.BlockCopy(px,0,b,0,b.Length);File.WriteAllBytes(Path.Combine(args[1],name+"-"+w+"x"+h+".argb"),b);}return 0;}
  try{return Run();}catch(Exception e){Console.WriteLine("OVERLAY_CORE_ERROR "+e.GetType().Name+" "+e.Message);return 1;}
 }
}
