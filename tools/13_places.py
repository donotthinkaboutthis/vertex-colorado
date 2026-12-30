"""Real shops, gas stations, bus stops, benches, camp sites and viewpoints from Overture Maps, as plain lists for 14_places.mjs.
python3 tools/00_overture.py places; python3 tools/00_overture.py infra; python3 tools/00_overture.py landuse
python3 tools/13_places.py ~/gis/work/places.json; node tools/14_places.mjs ~/gis/work/places.json"""
import sys, json, re, os
import pyarrow.parquet as pq, shapely
from common import RAW, to_xz
G = {'food': 'restaurant casual_eatery fast_food_restaurant food_court food_and_drink buffet_restaurant', 'cafe': 'coffee_shop cafe smoothie_juice_bar non_alcoholic_beverage_venue bakery', 'bar': 'bar brewery winery distillery lounge alcoholic_beverage_venue',
 'grocery': 'food_and_beverage_store convenience_store kiosk market farmers_market', 'clothes': 'fashion_and_apparel_store shoe_store', 'home': 'hardware_home_and_garden_store vehicle_parts_store', 'sport': 'sporting_goods_store recreational_equipment_rental', 'pharmacy': 'pharmacy_and_drug_store vision_or_eye_care_clinic',
 'bank': 'bank_or_credit_union', 'hotel': 'hotel lodging resort inn bed_and_breakfast', 'shop': 'specialty_store flowers_and_gifts_store arts_crafts_and_hobby_store books_music_and_video_store toys_and_games_store second_hand_store electronics_store animal_and_pet_store personal_care_and_beauty_store office_supply_store musical_instrument_and_pro_audio_store art_gallery shopping',
 'service': 'laundry_service gym fitness_studio shipping_or_delivery_service personal_or_beauty_service', 'big': 'department_store superstore warehouse_club_store discount_store shopping_mall', 'show': 'movie_theater theatre_venue music_venue museum library arcade'}
KIND = {c: i for i, v in enumerate(G.values()) for c in v.split()}
def name(s):
    s = re.sub(r'\s+', ' ', s.replace('\u2014', '-').replace('\u2013', '-').replace('\u2019', "'")).strip(); s = re.split(r' [-|:] | \(|, | #| @ |\s*\|\s*', s)[0].strip(); s = re.sub(r'\s*\b(LLC|Inc|Ltd|Corp)\b\.?,?$', '', s, flags=re.I).strip(' ,')
    if s.isupper() and len(s) > 4: s = ' '.join(w if len(w) < 4 and w not in ('THE', 'AND', 'OF', 'BAR', 'INN', 'SKI', 'PUB', 'SPA') else w.capitalize() for w in s.split())
    return s if 2 <= len(s) <= 34 and re.match(r"^[\w\s&'.!+/-]+$", s) and not re.search(r'\d{4,}|https?|www', s) else None
stores, gas = [], []
for r in pq.read_table(RAW + 'places.parquet').to_pylist():
    c, n = r['basic_category'], name((r['names'] or {}).get('primary') or ''); p = shapely.from_wkb(r['geometry']); x, z = to_xz(p.x, p.y); q = r['confidence'] or 0
    if not n: continue
    row = [n, KIND.get(c, 3), round(float(x), 1), round(float(z), 1), round(q, 2)]
    if c in ('gas_station', 'fueling_station') and q > .55 and not re.search(r'charg|propane|heating|electri', n, re.I): row[0] = re.sub(r' (Gas Station|Gas|Fuel Station|Fuel Center|Fuel)$', '', n, flags=re.I); gas.append(row)
    elif c in KIND and q > .72: stores.append(row) if c != 'personal_or_beauty_service' or q > .9 else None
spots = {k: [] for k in ('stop', 'bench', 'camp', 'view', 'toilet')}; W = {'bus_stop': 'stop', 'bench': 'bench', 'camp_site': 'camp', 'viewpoint': 'view'}
for r in pq.read_table(RAW + 'infra.parquet', columns=['class', 'geometry']).to_pylist():
    k = W.get(r['class'])
    if k: p = shapely.from_wkb(r['geometry']).centroid; x, z = to_xz(p.x, p.y); spots[k].append([round(float(x), 1), round(float(z), 1)])
area = {'dogs': [], 'play': [], 'ranch': [], 'park': []}; L = {'dog_park': 'dogs', 'camp_site': 'camp', 'park': 'park', 'meadow': 'ranch', 'farmland': 'ranch', 'farmyard': 'ranch', 'animal_keeping': 'ranch'}
for r in pq.read_table(RAW + 'landuse.parquet', columns=['class', 'geometry']).to_pylist():
    k = L.get(r['class'])
    if not k: continue
    g = shapely.from_wkb(r['geometry']); p = g.representative_point(); x, z = to_xz(p.x, p.y); a = g.area * 85840 * 111027
    if k == 'camp': spots['camp'].append([round(float(x), 1), round(float(z), 1)])
    elif a > (900 if k == 'dogs' else 4000): area[k].append([round(float(x), 1), round(float(z), 1), round(min(400, (a / 3.14) ** .5))])
del spots['toilet']; del area['play']
os.makedirs(os.path.dirname(sys.argv[1]), exist_ok=True); json.dump({'stores': stores, 'gas': gas, **spots, **area}, open(sys.argv[1], 'w')); print(len(stores), len(gas), {k: len(v) for k, v in {**spots, **area}.items()})
