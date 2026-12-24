import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, pyarrow.parquet as pq, sys, os, time
from concurrent.futures import ThreadPoolExecutor
R='2026-12-16.0'
W,S,E,N=-106.47,39.32,-104.58,39.96
def get(name,theme,typ,cols):
    t=time.time()
    f=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY'),request_timeout=60,connect_timeout=20,tls_ca_file_path='/root/.ccr/ca-bundle.crt') if 0 else fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY'),request_timeout=60,connect_timeout=20)
    d=ds.dataset(f'overturemaps-us-west-2/release/{R}/theme={theme}/type={typ}/',filesystem=f)
    flt=(pc.field('bbox','xmin')<E)&(pc.field('bbox','xmax')>W)&(pc.field('bbox','ymin')<N)&(pc.field('bbox','ymax')>S)
    have=d.schema.names
    tb=d.to_table(columns=[c for c in cols if c in have],filter=flt)
    pq.write_table(tb,f'/root/gis/raw/{name}.parquet')
    print(name,tb.num_rows,round(time.time()-t),flush=True)
J={'infra':('base','infrastructure',['id','names','subtype','class','height','geometry','source_tags']),
'water':('base','water',['id','names','subtype','class','geometry']),
'landuse':('base','land_use',['id','names','subtype','class','geometry']),
'land':('base','land',['id','names','subtype','class','elevation','geometry']),
'segments':('transportation','segment',['id','names','subtype','class','subclass','road_surface','road_flags','level_rules','routes','width_rules','access_restrictions','connectors','geometry']),
'buildings':('buildings','building',['id','names','subtype','class','height','num_floors','roof_shape','facade_color','geometry']),
'places':('places','place',['id','names','categories','basic_category','confidence','geometry']),
'divisions':('divisions','division',['id','names','subtype','class','population','geometry'])}
a=sys.argv[1]; get(a,*J[a])
