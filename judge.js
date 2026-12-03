/* ============================================================
   手寫比對：把孩子寫的筆跡和「正確字形」做形狀比對，
   用來擋掉亂畫、太小、只畫一點的情況，並給出分級回饋。
   不需要網路，全部在裝置上計算。
   ============================================================ */
(function () {
  var FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei","Heiti TC","Noto Sans CJK TC",sans-serif';

function blur(src,w,h,r){var out=new Float32Array(w*h),tmp=new Float32Array(w*h),x,y,k,s,c;
    for(y=0;y<h;y++){for(x=0;x<w;x++){s=0;c=0;for(k=-r;k<=r;k++){var xx=x+k;if(xx>=0&&xx<w){s+=src[y*w+xx];c++;}}tmp[y*w+x]=s/(2*r+1);}}
    for(x=0;x<w;x++){for(y=0;y<h;y++){s=0;for(k=-r;k<=r;k++){var yy=y+k;if(yy>=0&&yy<h){s+=tmp[yy*w+x];}}out[y*w+x]=s/(2*r+1);}}
    return out;}
  // features: per cell [density, o0,o45,o90,o135] ; cells cw x ch
  function feats(g,w,h,cx,cy,br){
    var f=new Float32Array(w*h);for(var i=0;i<g.length;i++)f[i]=g[i];
    var b=blur(f,w,h,br),F=new Float32Array(cx*cy*5);
    for(var y=1;y<h-1;y++)for(var x=1;x<w-1;x++){
      var gx=(b[(y-1)*w+x+1]+2*b[y*w+x+1]+b[(y+1)*w+x+1])-(b[(y-1)*w+x-1]+2*b[y*w+x-1]+b[(y+1)*w+x-1]);
      var gy=(b[(y+1)*w+x-1]+2*b[(y+1)*w+x]+b[(y+1)*w+x+1])-(b[(y-1)*w+x-1]+2*b[(y-1)*w+x]+b[(y-1)*w+x+1]);
      var m=Math.sqrt(gx*gx+gy*gy);if(m<1e-4)continue;
      var a=Math.atan2(gy,gx);if(a<0)a+=Math.PI;       // 0..PI gradient dir
      // stroke dir = gradient dir + 90deg ; bin into 4 undirected
      var s=(a+Math.PI/2)%Math.PI,bin=Math.floor((s+Math.PI/8)/(Math.PI/4))%4;
      var ci=Math.min(cx-1,Math.floor(x/w*cx)),cj=Math.min(cy-1,Math.floor(y/h*cy));
      F[(cj*cx+ci)*5+1+bin]+=m;
    }
    for(var j=0;j<cy;j++)for(var i2=0;i2<cx;i2++){var d=0,n=0;
      for(var yy=Math.floor(j*h/cy);yy<Math.floor((j+1)*h/cy);yy++)for(var xx=Math.floor(i2*w/cx);xx<Math.floor((i2+1)*w/cx);xx++){d+=b[yy*w+xx];n++;}
      F[(j*cx+i2)*5]=d/n*2;}
    return F;}
  function cos(a,b){var s=0,na=0,nb=0;for(var i=0;i<a.length;i++){s+=a[i]*b[i];na+=a[i]*a[i];nb+=b[i]*b[i];}return na&&nb?s/Math.sqrt(na*nb):0;}
  
  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  function bbox(data, w, h) {
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    return x1 < 0 ? null : { x0: x0, y0: y0, x1: x1 + 1, y1: y1 + 1 };
  }

  function toGrid(cv) {
    var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, g = new Uint8Array(cv.width * cv.height);
    for (var i = 0; i < g.length; i++) g[i] = d[i * 4 + 3] > 60 ? 1 : 0;
    return g;
  }

  function dilate(g, w, h, r) {
    var out = new Uint8Array(g.length), x, y, dx, dy;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      if (!g[y * w + x]) continue;
      for (dy = -r; dy <= r; dy++) for (dx = -r; dx <= r; dx++) {
        var nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && dx * dx + dy * dy <= r * r + 1) out[ny * w + nx] = 1;
      }
    }
    return out;
  }

  /* 範本：把文字畫成 w×h 的點陣 */
  function drawTemplate(w, h, paint) {
    var c = mk(w, h), ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    paint(ctx, w, h);
    return c;
  }
  function hanTemplate(ch, n, font) {
    return drawTemplate(n, n, function (ctx, w, h) {
      ctx.font = '500 ' + Math.round(w * 0.84) + 'px ' + (font || FONT);
      ctx.fillText(ch, w / 2, h * 0.53);
    });
  }
  function zyTemplate(info, w, h, font) {
    return drawTemplate(w, h, function (ctx) {
      var n = info.stack.length, neutral = info.tone === '˙';
      var rows = n + (neutral ? 1 : 0);
      var cell = Math.min(h * 0.86 / rows, w * 0.62), fs = cell * 0.9;
      var cx = w * (info.tone && !neutral ? 0.4 : 0.5);
      var top = (h - cell * rows) / 2;
      ctx.font = '500 ' + Math.round(fs) + 'px ' + (font || FONT);
      var i = 0;
      if (neutral) { ctx.fillText('˙', cx, top + cell * 0.5); i = 1; }
      info.stack.forEach(function (s, k) { ctx.fillText(s, cx, top + cell * (i + k + 0.5)); });
      if (info.tone && !neutral) {
        var ty = info.tone === 'ˊ' ? top + cell * 0.5 : info.tone === 'ˇ' ? top + cell * (rows - 0.5) : top + cell * 0.8;
        ctx.fillText(info.tone, w * 0.84, ty);
      }
    });
  }

  /* 把孩子的筆跡縮放到範本外框，再比較重疊度 */
  function compare(inkCv, tplCv, gw, gh, r, minSpan, cx, cy, br) {
    var ictx = inkCv.getContext('2d'), id = ictx.getImageData(0, 0, inkCv.width, inkCv.height);
    var ub = bbox(id.data, inkCv.width, inkCv.height);
    if (!ub) return { score: 0, level: 'empty' };
    var tg = toGrid(tplCv), tb = bbox(tplCv.getContext('2d').getImageData(0, 0, gw, gh).data, gw, gh);
    var spanW = (ub.x1 - ub.x0) / inkCv.width, spanH = (ub.y1 - ub.y0) / inkCv.height;
    if (Math.max(spanW, spanH) < minSpan) return { score: 0, level: 'small', spanW: spanW, spanH: spanH };
    var norm = mk(gw, gh), nctx = norm.getContext('2d');
    nctx.imageSmoothingEnabled = true;
    nctx.drawImage(inkCv, ub.x0, ub.y0, ub.x1 - ub.x0, ub.y1 - ub.y0, tb.x0, tb.y0, tb.x1 - tb.x0, tb.y1 - tb.y0);
    var ug = toGrid(norm), du = dilate(ug, gw, gh, r), dt = dilate(tg, gw, gh, r);
    var tc = 0, uc = 0, hitT = 0, hitU = 0;
    for (var i = 0; i < tg.length; i++) {
      if (tg[i]) { tc++; if (du[i]) hitT++; }
      if (ug[i]) { uc++; if (dt[i]) hitU++; }
    }
    var recall = tc ? hitT / tc : 0, precision = uc ? hitU / uc : 0;
    var f = (recall + precision) ? 2 * recall * precision / (recall + precision) : 0;
    var hog = cos(feats(ug, gw, gh, cx, cy, br), feats(tg, gw, gh, cx, cy, br));
    return { score: hog, overlap: f, recall: recall, precision: precision, level: 'ok', _ug: ug, _tg: tg, _w: gw, _h: gh };
  }

  var ZYC = { cx: 3, cy: 8, br: 2 };
  var TH = { han: { good: 0.72, near: 0.58 }, zy: { good: 0.78, near: 0.62 } };
  function grade(res, th) {
    if (res.level === 'empty' || res.level === 'small') return res;
    res.level = res.score >= th.good ? 'good' : res.score >= th.near ? 'near' : 'bad';
    return res;
  }

  window.Judge = {
    TH: TH,
    han: function (canvas, ch) {
      return grade(compare(canvas, hanTemplate(ch, 64), 64, 64, 4, 0.30, 6, 6, 2), TH.han);
    },
    zy: function (canvas, info) {
      return grade(compare(canvas, zyTemplate(info, 40, 110), 40, 110, 4, 0.28, ZYC.cx, ZYC.cy, ZYC.br), TH.zy);
    },
    _hanTemplate: hanTemplate, _zyTemplate: zyTemplate, ZYC: ZYC
  };
})();
