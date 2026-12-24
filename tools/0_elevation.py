import math,os,urllib.request,concurrent.futures as cf,time
Z=13;W,S,E,N=-106.47,39.32,-104.58,39.96
def xy(lo,la):
    n=2**Z;return int((lo+180)/360*n),int((1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n)
x0,y0=xy(W,N);x1,y1=xy(E,S);print(x0,x1,y0,y1,(x1-x0+1)*(y1-y0+1))
os.makedirs(f'/root/gis/raw/dem{Z}',exist_ok=True)
def g(a):
    x,y=a;p=f'/root/gis/raw/dem{Z}/{x}_{y}.png'
    if os.path.exists(p):return
    for i in range(6):
        try:
            b=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png',timeout=30).read();open(p,'wb').write(b);return
        except Exception as e: time.sleep(1+i)
    print('fail',a)
with cf.ThreadPoolExecutor(24) as ex:list(ex.map(g,[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]))
