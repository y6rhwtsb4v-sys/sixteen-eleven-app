// What the phone's own picture classifier saw, turned into foods to choose from. Names only: no amount and
// no calorie figure ever comes from the picture, and the person picks the food and the portion.
import { search } from './foods.js';

// classifier word | name shown | words to look up in the USDA list (the name, unless given)
// Words for a whole class of things ("food", "fruit", "citrus_fruit", "drink") are left out on purpose.
const TABLE = `
apple|Apple|apple raw
apricot|Apricot|apricot raw
artichoke|Artichoke|artichoke cooked
arugula|Arugula|arugula raw
asparagus|Asparagus|asparagus cooked
avocado|Avocado|avocado raw
bacon|Bacon|bacon cooked
bagel|Bagel
baklava|Baklava
banana|Banana|banana raw
bean|Beans|beans cooked
beef|Beef|beef cooked
beer|Beer
beet|Beets|beets cooked
bell_pepper|Bell pepper|peppers sweet raw
biryani|Biryani
biscotti|Biscotti
biscuit|Biscuit|biscuits plain
blackberry|Blackberries|blackberries raw
blueberry|Blueberries|blueberries raw
bread|Bread
broccoli|Broccoli|broccoli cooked
brownie|Brownie|brownies
bruschetta|Bruschetta
burrito|Burrito
butter|Butter|butter salted
cake|Cake
candy|Candy
candy_cane|Candy cane|candies hard
cantaloupe|Cantaloupe|melons cantaloupe raw
caramel|Caramel|candies caramels
carrot|Carrots|carrots raw
cashew|Cashews|cashew nuts
cauliflower|Cauliflower|cauliflower cooked
celery|Celery|celery raw
cereal|Cereal|cereals ready to eat
cheese|Cheese
cheesecake|Cheesecake
cherry|Cherries|cherries sweet raw
chocolate|Chocolate|candies milk chocolate
cocktail|Cocktail|alcoholic beverage daiquiri
coconut|Coconut|nuts coconut meat raw
coffee|Coffee|coffee brewed
coleslaw|Coleslaw
cookie|Cookie|cookies
corn|Corn|corn sweet cooked
crab|Crab|crab cooked
cranberry|Cranberries|cranberries raw
crepe|Crepe|crepes
croissant|Croissant|croissants butter
cucumber|Cucumber|cucumber raw
cupcake|Cupcake|cupcake
donut|Doughnut|doughnuts
dumpling|Dumplings
edamame|Edamame
egg|Egg|egg whole cooked
eggplant|Eggplant|eggplant cooked
falafel|Falafel
fig|Figs|figs raw
fish|Fish|fish cooked
flan|Flan
fried_chicken|Fried chicken|chicken fried
fried_egg|Fried egg|egg fried
fries|French fries|potatoes french fried
fruitcake|Fruitcake
garlic|Garlic|garlic raw
grape|Grapes|grapes raw
grapefruit|Grapefruit|grapefruit raw pink
green_beans|Green beans|beans snap green cooked
grilled_chicken|Grilled chicken|chicken breast grilled
guacamole|Guacamole
guava|Guava|guavas raw
gyoza|Dumplings|dumplings
habanero|Hot pepper|peppers hot chili raw
ham|Ham
hamburger|Hamburger
honey|Honey
honeydew|Honeydew|melons honeydew raw
hotdog|Hot dog|frankfurter
hummus|Hummus
ice_cream|Ice cream|ice creams vanilla
jalapeno|Jalapeno|peppers jalapeno raw
jello|Gelatin dessert|gelatin desserts
juice|Juice
kebab|Kebab
kiwi|Kiwi|kiwifruit raw
kohlrabi|Kohlrabi|kohlrabi raw
leek|Leeks|leeks raw
lemon|Lemon|lemons raw without peel
lettuce|Lettuce|lettuce raw
lime|Lime|limes raw
lobster|Lobster|lobster cooked
lychee|Lychee|litchis raw
macadamia|Macadamia nuts|macadamia nuts
mandarine|Tangerine|tangerines mandarin oranges raw
mango|Mango|mangos raw
meatball|Meatballs|meatballs
melon|Melon|melons raw
milkshake|Milkshake|milk shakes
muffin|Muffin|muffins
mushroom|Mushrooms|mushrooms raw
mussel|Mussels|mussel cooked
naan|Naan|bread naan
nachos|Nachos
nectarine|Nectarine|nectarines raw
oatmeal|Oatmeal|cereals oats cooked
omelet|Omelet|egg omelet
onion|Onion|onions raw
oranges|Orange|oranges raw all varieties
oyster|Oysters|mollusks oyster cooked
paella|Paella
pancake|Pancakes|pancakes
papaya|Papaya|papayas raw
passionfruit|Passion fruit|passion fruit raw
pasta|Pasta|pasta cooked
pastry|Pastry|danish pastry
pea|Peas|peas green cooked
peach|Peach|peaches raw
peanut|Peanuts
pear|Pear|pears raw
pecan|Pecans|nuts pecans
pepperoni|Pepperoni
persimmon|Persimmon|persimmons raw
pickle|Pickles|pickles cucumber
pie|Pie
pierogi|Pierogi
pineapple|Pineapple|pineapple raw
pistachio|Pistachios|pistachio nuts
pita|Pita bread|bread pita
pizza|Pizza
plum|Plum|plums raw
pomegranate|Pomegranate|pomegranates raw
popcorn|Popcorn|popcorn
popsicle|Ice pop|ice pop
potato|Potato|potato baked
pretzel|Pretzels|pretzels
pudding|Pudding|puddings
pumpkin|Pumpkin|pumpkin cooked
quesadilla|Quesadilla
quinoa|Quinoa|quinoa cooked
radish|Radishes|radishes raw
ramen|Ramen|soup ramen noodle
raspberry|Raspberries|raspberries raw
red_wine|Red wine|alcoholic beverage wine red
rhubarb|Rhubarb|rhubarb
rice|Rice|rice white cooked
salami|Salami
salmon|Salmon|salmon cooked
samosa|Samosa
sardine|Sardines|sardine canned
satay|Satay
sauerkraut|Sauerkraut
sausage|Sausage
scallop|Scallops|scallop cooked
scone|Scone|scones
scrambled_eggs|Scrambled eggs|egg scrambled
smoothie|Smoothie
soda|Soft drink|carbonated beverage cola
souffle|Souffle
soup|Soup
spaghetti|Spaghetti|spaghetti cooked
spareribs|Spareribs|pork spareribs cooked
spinach|Spinach|spinach cooked
springroll|Spring roll|egg rolls
starfruit|Star fruit|carambola raw
steak|Steak|beef steak cooked
strawberry|Strawberries|strawberries raw
strudel|Strudel
sushi|Sushi
tabbouleh|Tabbouleh
taco|Taco
tea_drink|Tea|tea brewed
tempura|Tempura
tiramisu|Tiramisu
tomato|Tomato|tomatoes red ripe raw
tortilla|Tortilla|tortillas
tuna|Tuna|tuna
turmeric|Turmeric|spices turmeric
waffle|Waffle|waffles
watermelon|Watermelon|watermelon raw
white_bread|White bread|bread white
white_wine|White wine|alcoholic beverage wine white
wine|Wine|alcoholic beverage wine
wonton|Wonton|wonton
yogurt|Yogurt|yogurt plain
zucchini|Zucchini|squash zucchini cooked
`;

export const LABELS = new Map(TABLE.trim().split('\n').map(line => {
  const [id, name, query] = line.split('|');
  return [id, { name, query: query || name }];
}));

// Below this the classifier is only listing the next words in its vocabulary.
const LEAST = 0.02;
const MOST = 6;

/** labels: [{id, c}] from the plugin's classify. Returns [{name, foods}], most likely first. */
export function suggestFoods(labels, idx) {
  const out = [];
  for (const { id, c } of [...(labels || [])].sort((a, b) => b.c - a.c)) {
    const entry = LABELS.get(id);
    if (!entry || !(c >= LEAST) || out.some(g => g.name === entry.name)) continue;
    const foods = search(idx, entry.query, 4);
    if (foods.length) out.push({ name: entry.name, foods });
    if (out.length === MOST) break;
  }
  return out;
}
