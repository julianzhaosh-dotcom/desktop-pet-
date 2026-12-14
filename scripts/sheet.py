import sys
from PIL import Image
def sheet(names, out, crop=None, cols=3, w=480):
    ims=[]
    for n in names:
        im=Image.open(n).convert('RGB')
        if crop: im=im.crop(crop)
        r=w/im.width; im=im.resize((w,int(im.height*r)))
        ims.append(im)
    h=max(i.height for i in ims); rows=(len(ims)+cols-1)//cols
    S=Image.new('RGB',(w*cols,h*rows),'white')
    for i,im in enumerate(ims): S.paste(im,((i%cols)*w,(i//cols)*h))
    S.save(out)
if __name__=='__main__':
    d='screenshots/'; sp=['mochi','lumi','bamboo']
    sheet([d+f'{s}-08-gear.png' for s in sp]+[d+f'{s}-09-gear-sit.png' for s in sp], '/tmp/gear.png', crop=(560,380,880,700))
    sheet([d+f'{s}-02-desktop.png' for s in sp]+[d+f'{s}-03-walk.png' for s in sp]+[d+f'{s}-04-sleep.png' for s in sp], '/tmp/poses.png', crop=(420,420,1100,760))
    sheet([d+f'{s}-10-duel.png' for s in sp]+[d+f'{s}-11-duel2.png' for s in sp], '/tmp/duels.png', crop=(270,150,1170,750))
    sheet([d+f'{s}-12-duel-end.png' for s in sp]+[d+f'{s}-06-cards.png' for s in sp], '/tmp/misc.png')
