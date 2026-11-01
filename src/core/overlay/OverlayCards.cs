using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
// Info cards of the overlay core: rounded card art (CardArt) with title and text, top right left of the assistant
// symbol, newest on top, at most three, below a visible panel. Slide in 300 ms, fade out 400 ms.
static class OverlayCards {
 public static readonly Dictionary<string,CardArt.Rgb> Accents=new Dictionary<string,CardArt.Rgb>{
  {"info",new CardArt.Rgb(3,169,244)},{"lock",new CardArt.Rgb(67,160,71)},{"unlock",new CardArt.Rgb(251,140,0)},
  {"fish",new CardArt.Rgb(0,172,193)},{"washer",new CardArt.Rgb(57,73,171)},{"dryer",new CardArt.Rgb(142,36,170)},
  {"dishwasher",new CardArt.Rgb(30,136,229)},{"oven",new CardArt.Rgb(229,57,53)},{"bell",new CardArt.Rgb(255,179,0)},
  {"alarm",new CardArt.Rgb(213,0,0)},{"warning",new CardArt.Rgb(244,81,30)},{"water",new CardArt.Rgb(2,136,209)},{"package",new CardArt.Rgb(141,110,99)},
  {"vacuum",new CardArt.Rgb(0,137,123)},{"door",new CardArt.Rgb(124,179,66)},{"trash",new CardArt.Rgb(104,159,56)}};
 const string Lib="libevas.so.1";
 [DllImport(Lib)] static extern IntPtr evas_object_evas_get(IntPtr obj);
 [DllImport(Lib)] static extern IntPtr evas_object_image_filled_add(IntPtr evas);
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
 [DllImport(Lib)] static extern void evas_object_del(IntPtr obj);
 [DllImport(Lib)] static extern void evas_object_pass_events_set(IntPtr obj,int pass);
 const int CardW=640,CardH=140,Right=1770,Top=30,Gap=4,MaxCards=3;
 sealed class Card{public IntPtr Image,Title,Text;public int X,Y;public float Alpha;}
 static readonly List<Card> cards=new List<Card>();
 static readonly Dictionary<string,uint[]> art=new Dictionary<string,uint[]>();
 public static void Show(string title,string text,string icon,int seconds){
  if(!Accents.ContainsKey(icon??""))icon="info";
  uint[] pixels;lock(art){if(!art.TryGetValue(icon,out pixels))art[icon]=pixels=CardArt.Card(CardW,CardH,Accents[icon]);}
  Card card=null;
  GuidedOverlay.Invoke(()=>{
   var canvas=evas_object_evas_get(GuidedOverlay.Window);
   card=new Card{Image=evas_object_image_filled_add(canvas),Title=evas_object_text_add(canvas),Text=evas_object_text_add(canvas),Alpha=0};
   evas_object_image_size_set(card.Image,CardW,CardH);evas_object_image_alpha_set(card.Image,1);evas_object_image_data_copy_set(card.Image,pixels);
   evas_object_image_data_update_add(card.Image,0,0,CardW,CardH);evas_object_resize(card.Image,CardW,CardH);
   evas_object_text_font_set(card.Title,"Sans:style=Bold",30);evas_object_text_text_set(card.Title,title);
   evas_object_text_font_set(card.Text,"Sans",22);evas_object_text_text_set(card.Text,text??"");
   foreach(var o in new[]{card.Image,card.Title,card.Text}){evas_object_pass_events_set(o,1);evas_object_show(o);}
   if(cards.Count>=MaxCards)Remove(cards[0]);cards.Add(card);Place(card,1920);Restack();
  });
  Task.Run(async()=>{
   for(int i=1;i<=10;i++){await Task.Delay(30);float t=i/10f,e=1-(1-t)*(1-t)*(1-t);GuidedOverlay.Invoke(()=>{if(card==null||!cards.Contains(card))return;card.Alpha=t;Place(card,(int)(1920+(card.X-1920)*e));});}
   await Task.Delay(seconds*1000);
   for(int i=9;i>=0;i--){await Task.Delay(40);float a=i/10f;GuidedOverlay.Invoke(()=>{if(card==null||!cards.Contains(card))return;card.Alpha=a;Place(card,card.X);if(a==0){Remove(card);Restack();}});}
  });
 }
 static void Place(Card c,int x){
  int a=(int)(255*c.Alpha);evas_object_color_set(c.Image,a,a,a,a);evas_object_move(c.Image,x,c.Y);
  evas_object_color_set(c.Title,a,a,a,a);evas_object_move(c.Title,x+CardArt.Margin+124,c.Y+CardArt.Margin+20);
  int g=(int)(200*c.Alpha);evas_object_color_set(c.Text,g,g,g,a);evas_object_move(c.Text,x+CardArt.Margin+124,c.Y+CardArt.Margin+64);
 }
 // Newest card on top, older ones below it; below the panel while one is shown. Main loop only.
 public static void Restack(){int top=OverlayPanel.Bottom>0?OverlayPanel.Bottom+Gap:Top;for(int i=0;i<cards.Count;i++){var c=cards[i];c.X=Right-CardW+CardArt.Margin;c.Y=top-CardArt.Margin+(cards.Count-1-i)*(CardH-2*CardArt.Margin+Gap);Place(c,c.X);}}
 static void Remove(Card c){cards.Remove(c);evas_object_del(c.Image);evas_object_del(c.Title);evas_object_del(c.Text);}
}
