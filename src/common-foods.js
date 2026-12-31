// The foods people type most, and which USDA entry and USDA portion each one most likely means.
// Only ids and the start of a portion's description are written here: every name, weight and calorie
// figure comes from the USDA list itself. Nothing is renamed.
//
// phrase|other phrase : id : normal portion : portion for one, when counting
//   normal portion  the start of a portion description, "100" for 100 g, or "n*start" for n of them
//   counting        the start of a description ("pieces" of "6 pieces" gives one piece), or "no" when
//                   "two of them" has no honest weight
export const COMMON = `
egg|hard boiled egg|boiled egg:01129:large
raw egg:01123:large
fried egg:01128:large
scrambled egg:01132:large
egg white:01124:large
omelet|omelette|egg omelet:01130:large
bacon:10862:slice
turkey bacon:07973:slice
sausage|sausage link|breakfast sausage:07064:link:link
sausage patty:07064:patty:patty
italian sausage:07089:link:link
ham:07029:slice:slice
deli turkey|turkey slice|sliced turkey:07046:slice:slice
salami:07072:slice:slice
pepperoni:07057:15*piece:piece
bologna:07007:slice:slice
hot dog|frankfurter|wiener:07945:frankfurter:frankfurter
bread|white bread|slice of bread:18069:slice:slice
wheat bread|whole wheat bread|whole grain bread|brown bread:18075:slice:slice
toast|white toast:18070:slice:slice
wheat toast|whole wheat toast:18076:slice:slice
rye bread:18060:slice:slice
sourdough|sourdough bread|french bread:18029:2*oz:no
bagel:18001:bagel:bagel
english muffin:18258:muffin:muffin
croissant:18239:croissant, medium:croissant, medium
biscuit:18009:medium:medium
dinner roll:18347:roll:roll
hamburger bun|hot dog bun|bun:18350:roll:roll
pita|pita bread:18041:pita, large:pita, large
naan:28307:piece:piece
tortilla|flour tortilla:18364:tortilla:tortilla
corn tortilla:18363:tortilla:tortilla
pancake:18293:pancake (6:pancake (6
waffle:18367:waffle:waffle
french toast:18269:slice:slice
donut|doughnut|glazed donut|glazed doughnut:18255:doughnut, medium:doughnut, medium
muffin|blueberry muffin:18274:medium:medium
cinnamon roll|cinnamon bun:18964:bun:bun
pop tart|toaster pastry:18362:pastry:pastry
oatmeal|porridge:08121:cup:no
grits:08091:cup:no
cream of wheat:08103:cup:no
cereal|corn flake:08020:cup:no
cheerio:08013:cup:no
frosted flake:08069:cup:no
raisin bran:08060:cup:no
granola:08037:0.5*cup:no
granola bar:19015:bar:bar
rice|white rice:20045:cup:no
brown rice:20037:cup:no
fried rice:36602:cup:no
pasta|spaghetti|noodle:20121:cup spaghetti not:no
egg noodle:20310:cup:no
quinoa:20137:cup:no
couscous:20029:cup, cooked:no
macaroni and cheese|mac and cheese|mac n cheese:32005:cup:no
lasagna:22977:piece center:piece center
spaghetti with meat sauce:36630:serving:serving
banana:09040:medium:medium
apple:09003:medium:medium
orange:09200:fruit:fruit
grape:09132:cup:grapes
strawberry:09316:cup, whole:medium
blueberry:09050:cup:no
raspberry:09302:cup:no
blackberry:09042:cup:no
watermelon:09326:cup, diced:wedge
cantaloupe:09181:cup, cubes:no
pineapple:09266:cup:slice
mango:09176:cup:fruit
peach:09236:medium:medium
pear:09252:medium:medium
cherry:09070:cup, without:cherry
plum:09279:fruit:fruit
nectarine:09191:medium:medium
tangerine|clementine|mandarin:09218:medium:medium
grapefruit:09112:fruit:fruit
kiwi:09148:fruit:fruit
lemon:09150:fruit:fruit
avocado:09037:avocado:avocado
raisin:09298:small box:raisins
date:09421:date:date
apple sauce|applesauce:09019:cup:no
orange juice|oj:09206:cup:no
apple juice:09400:cup:no
broccoli:11091:cup, chopped:no
carrot:11124:medium:medium
baby carrot:11960:NLEA:medium
corn|sweet corn:11168:ear medium:ear medium
green bean:11053:cup:no
pea:11305:cup:no
spinach:11457:cup:no
lettuce:11252:cup shredded:no
tomato:11529:medium whole:medium whole
cherry tomato:11529:cup cherry:cherry
cucumber:11205:cucumber:cucumber
onion:11282:medium:medium
bell pepper|red pepper:11821:medium:medium
green pepper:11333:medium:medium
mushroom:11260:cup, pieces:medium
celery:11143:stalk, medium:stalk, medium
cauliflower:11135:cup chopped:no
asparagus:11012:4 spears:spears
zucchini:11477:medium:medium
cabbage:11109:cup, chopped:no
kale:11233:cup:no
brussels sprout:11099:0.5 cup:sprout
baked potato|potato:11674:potato medium:potato medium
sweet potato:11508:medium:medium
mashed potato:11657:cup:no
french fry|fries|french fries|chips and fries:21138:serving medium:no
hash brown:21026:patty:patty
onion ring:11296:10 rings, medium:10 rings, medium
salsa:06164:2 tbsp:no
hummus:16158:tbsp:no
pickle:11937:spear:large
olive:09193:large:large
chicken breast|chicken|grilled chicken|grilled chicken breast:05747:piece:piece
roasted chicken breast:05064:0.5 breast:0.5 breast
chicken thigh:05098:thigh without:thigh without
chicken drumstick|drumstick:05069:drumstick with skin:drumstick with skin
chicken wing|wing:05103:piece:piece
fried chicken|fried chicken breast:21469:breast, with skin:breast, with skin
fried chicken thigh:21471:thigh with skin:thigh with skin
chicken nugget|nugget:21229:6 pieces:pieces
chicken tender|chicken strip|chicken finger:21401:serving:strip
turkey|turkey breast:05220:3 oz:no
steak|sirloin steak|sirloin:13451:3 oz:no
ground beef|hamburger meat|hamburger patty|beef patty:23568:patty:patty
pork chop:10064:chop:chop
pork:10064:3 oz:no
salmon:15237:3 oz:fillet
tuna|canned tuna:15121:can:can
tilapia:15262:fillet:fillet
cod:15016:fillet:fillet
shrimp|prawn:15271:3 oz:no
tofu:16126:0.5 cup:no
black bean|bean:16015:cup:no
pinto bean:16043:cup:no
kidney bean:16029:cup:no
chickpea|garbanzo bean:16057:cup:no
refried bean:16103:cup:no
lentil:16070:cup:no
edamame:11212:cup:no
rice and bean|rice and black bean|arroz con frijole:36405:cup:no
chili:16059:cup:no
chicken noodle soup:06419:serving:serving
tomato soup:06559:serving:serving
pizza|cheese pizza|slice of pizza:21299:slice:slice
pepperoni pizza:21302:slice:slice
sausage pizza:21484:slice:slice
hamburger|burger:21108:sandwich:sandwich
cheeseburger:21090:item:item
double cheeseburger:21395:sandwich:sandwich
big mac:21237:item:item
quarter pounder:21235:item:item
whopper:21252:item:item
chicken sandwich:21102:sandwich:sandwich
fish sandwich:21105:sandwich:sandwich
egg mcmuffin:21357:sandwich:sandwich
burrito:21063:item:item
bean and cheese burrito:21061:each burrito:each burrito
taco:21082:each taco:each taco
soft taco:21486:each taco:each taco
quesadilla:36052:quesadilla 8:quesadilla 8
nachos|nacho:21078:serving:serving
egg roll:22953:roll:roll
side salad|green salad:21379:item:item
coleslaw:21127:cup:no
potato salad:11414:cup:no
tuna salad:15128:cup:no
milk|whole milk:01077:cup:cup
2% milk|two percent milk|reduced fat milk:01079:cup:cup
1% milk|one percent milk|lowfat milk|low fat milk:01082:cup:cup
skim milk|nonfat milk|fat free milk:01085:cup:cup
chocolate milk:01102:cup:cup
almond milk:14091:cup:cup
soy milk:16139:cup:cup
half and half:01049:tbsp:no
cream|heavy cream:01053:tbsp:no
whipped cream:01054:tbsp:no
yogurt|plain yogurt:01117:container (6:container (6
greek yogurt:01256:container:container
cottage cheese:01012:4 oz:no
cheese|cheddar|cheddar cheese|slice of cheese:01009:slice (1 oz):slice (1 oz)
american cheese:01042:slice (1 oz):slice (1 oz)
mozzarella|mozzarella cheese:01026:oz:no
swiss cheese:01040:oz:no
provolone:01035:slice (1 oz):slice (1 oz)
feta|feta cheese:01019:oz:no
parmesan|parmesan cheese:01032:tbsp:no
cream cheese:01017:tbsp:no
sour cream:01056:tbsp:no
butter:01001:tbsp:pat
margarine:04611:tbsp:no
mayonnaise|mayo:04025:tbsp:no
ketchup|catsup:11935:tbsp:packet
mustard:02046:tsp:no
ranch|ranch dressing:04639:tablespoon:no
italian dressing:04114:tbsp:no
olive oil|oil:04053:tablespoon:no
vegetable oil|canola oil:04582:tbsp:no
coconut oil:04047:tbsp:no
peanut butter:16098:2 tbsp:no
jelly:19300:serving 1 tbsp:no
jam:19297:tbsp:no
honey:19296:tbsp:no
syrup|pancake syrup:19129:tbsp:no
maple syrup:19353:tbsp:no
sugar:19335:tsp:serving 1 cube
brown sugar:19334:tsp packed:no
bbq sauce|barbecue sauce:06150:tbsp:no
soy sauce:16123:tbsp:no
hot sauce:06168:tsp:no
gravy:06116:0.25*cup:no
marinara|pasta sauce|spaghetti sauce|tomato sauce:06931:serving:no
almond:12061:oz:almond
peanut:16090:oz:peanut
cashew:12585:oz:no
walnut:12155:oz:no
mixed nut|nut:12635:oz:no
sunflower seed:12537:oz:no
chia seed:12006:oz:no
trail mix:19059:oz:no
potato chip|chip:19411:oz:chips
tortilla chip:25028:oz:no
popcorn:19034:cup:no
pretzel:19047:oz:twists
cracker:18229:5 crackers:cracker, round
saltine|saltine cracker:18228:5 crackers:crackers
rice cake:19816:cake:cake
beef jerky|jerky:19002:oz:piece, large
meatball:07972:3 pieces:3 pieces
string cheese|cheese stick:01028:oz:no
corn on the cob|ear of corn:11181:ear:ear
cookie|chocolate chip cookie:18159:cookie:cookie
oatmeal cookie:18178:cookie, big:cookie, big
oreo:18166:3 cookie:cookie
brownie:18151:square, large:square, large
cake|chocolate cake:18096:piece (1/8:piece (1/8
cheesecake:18147:piece (1 NLEA:piece (1 NLEA
apple pie|pie:18301:piece (1/8:piece (1/8
pumpkin pie:18326:slice:slice
ice cream|vanilla ice cream:19095:serving:serving
frozen yogurt:19293:0.5 cup:no
pudding|chocolate pudding:19183:container refrigerat:container refrigerat
chocolate|chocolate bar|milk chocolate:19120:bar (1.55:bar (1.55
dark chocolate:19904:oz:no
m and m|m&m:19141:package:package
snicker:19155:bar (2:bar (2
gummy bear|gummy:19106:10 gummy bears:gummy bears
coffee|black coffee:14209:cup:cup
decaf|decaf coffee:14201:cup:cup
espresso:14210:fl oz:fl oz
tea|black tea|iced tea:14355:cup:cup
green tea:14278:cup:cup
sweet tea:14199:cup:cup
water:14555:cup:cup
soda|coke|cola|pepsi:14148:can or bottle (12:can or bottle (12
diet coke|diet soda|diet cola|diet pepsi:14416:can can:can can
sprite|lemon lime soda:14145:serving 12:serving 12
root beer:14157:can or bottle (12:can or bottle (12
lemonade:14293:cup:cup
red bull|energy drink:14154:can:can
beer:14003:can:can
light beer:14006:can or bottle:can or bottle
wine|glass of wine:14084:serving:serving
red wine:14096:serving:serving
white wine:14106:serving:serving
vodka|whiskey|rum|gin|tequila|liquor:14037:jigger:jigger
hot chocolate|cocoa:01105:cup:cup
milkshake|shake|vanilla shake:14347:milkshake:milkshake
protein powder|whey|whey protein|scoop of protein:14066:0.33 cup:no
`.trim().split('\n').map(line => {
  const [phrases, id, normal, each = null] = line.split(':');
  return { phrases: phrases.split('|'), id, normal, each };
});
