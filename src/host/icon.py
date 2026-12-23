from PIL import Image, ImageDraw
def mk(n):
    s=8;N=n*s;i=Image.new('RGBA',(N,N),(0,0,0,0));d=ImageDraw.Draw(i);u=N/32
    d.rounded_rectangle([0,0,N-1,N-1],5*u,fill='#17426F')
    w=max(1.4*u,s*1.1)
    d.line([(14*u,10*u),(23*u,10*u),(23*u,18*u)],fill='#FFC83D',width=int(max(2.2*u,s*1.4)))
    for x,y in((4,5),(16,18)):
        d.rectangle([x*u,y*u,(x+12)*u,(y+10)*u],fill='#F5F8F6');d.rectangle([x*u,y*u,(x+12)*u,(y+3.4)*u],fill='#FFC83D')
    return i.resize((n,n),Image.LANCZOS)
im=[mk(n) for n in(16,20,24,32,48,64,128,256)];im[-1].save('app.ico',sizes=[(i.width,i.width) for i in im],append_images=im[:-1])
