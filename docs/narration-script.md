# YOLO mode narration script

One recording per block, named exactly as the heading (any audio format).
The title card says the three intro lines, one per line of the card. Each
stop says its title as the card comes up, then its fact once the camera has
landed, and the card shows the fact as subtitles while it is read.

To add or replace takes, run `uv run scripts/narration.py <folder or files>`:
it trims each take to the voice, lengthens the pauses between sentences,
levels it, adds a soft hall reverb and writes
`public/audio/narration/<name>.mp3`. For a fact it also times the words
below against the take and writes them to `src/data/captions.json`, so edit
the words here first if a take says something different.

The `station-` blocks at the end are not in the show yet. The space
station joins YOLO mode once they are recorded; rename the takes then to
its number in the order (after the Moon is the natural place).

The `04b-earth-` blocks are in the show but not recorded yet: until they
are, Earth's card shows its words and stays up for a reading-time count.
Once they are recorded, take `04b-earth` out of `UNRECORDED` in
`tests/tour.test.js`. `00-intro-2` needs a new take too: the one recorded
says "Ten worlds", and with Earth the title card counts eleven.

Words to watch:
- Betelgeuse: BEET-el-jooz
- Urbain Le Verrier: oor-BAN luh vair-YAY
- Uranus: YOOR-uh-nus

---

## 00-intro-1
Buckle up.

## 00-intro-2
Eleven worlds. Six constellations. One galaxy.

## 00-intro-3
Every fact is real. Sit back.

## 01-milky-way-title
The heart of the Milky Way.

## 01-milky-way-fact
You are facing the centre of our galaxy, 26,000 light-years away, behind Sagittarius. A black hole four million times the mass of the Sun sits there. The light from there set out during the last Ice Age.

## 02-sun-title
The Sun.

## 02-sun-fact
The sunlight on your face left the Sun eight minutes ago. Before that, its energy spent tens of thousands of years, by some estimates over 100,000, bouncing its way out from the core. It holds 99.8 percent of all the mass in the Solar System.

## 03-mercury-title
Mercury.

## 03-mercury-fact
On average, Mercury is Earth's closest planet. Not Venus. It is the closest planet to every other planet too, because it never strays far from the Sun. And it has ice, in polar craters sunlight never reaches. A year there lasts just 88 days.

## 04-venus-title
Venus.

## 04-venus-fact
Venus takes 243 Earth days to spin once, longer than its 225-day year. It spins backwards, so the Sun rises in the west. It is hotter than Mercury: over 450 degrees Celsius on the ground. Hot enough to melt lead, day and night.

## 04b-earth-title
Earth.

## 04b-earth-fact
Earth is the only world known to have life, and the only one known to have liquid water on its surface. Ocean covers 71 percent of it. Right now, it is carrying you round the Sun at about 107,000 kilometres an hour.

## 05-moon-title
The Moon.

## 05-moon-fact
The Sun is about 400 times wider than the Moon and about 400 times farther away, so the Moon covers it almost exactly. That coincidence is why we get total eclipses. The Moon is drifting away, 3.8 centimetres farther every year. One day, the eclipses will stop.

## 06-mars-title
Mars.

## 06-mars-fact
Sunsets on Mars are blue. Its fine dust sends blue light toward you around the setting Sun, while the rest of the sky glows butterscotch. Its volcano, Olympus Mons, is about two and a half times as tall as Everest.

## 07-jupiter-title
Jupiter.

## 07-jupiter-fact
Jupiter is so heavy that it does not really orbit the Sun. The two circle a point just outside the Sun's surface. It weighs more than twice as much as all the other planets put together. And a day there lasts just 9 hours and 55 minutes.

## 08-saturn-title
Saturn.

## 08-saturn-fact
Saturn is less dense than water. Its main rings are about 270,000 kilometres across, but mostly only about 10 metres thick. Far thinner, for their size, than a sheet of paper.

## 09-uranus-title
Uranus.

## 09-uranus-fact
Uranus rolls round the Sun on its side, tipped over 98 degrees. Each pole gets 42 years of sunlight, then 42 years of night. William Herschel, who found it in 1781, wanted to call it George's Star, after his king.

## 10-neptune-title
Neptune.

## 10-neptune-fact
Neptune was found with maths before anyone saw it. In 1846, Urbain Le Verrier worked out where it had to be. And it was there. Its winds reach 2,000 kilometres an hour, the fastest in the Solar System. One orbit takes 165 years. Its first since we found it ended in 2011.

## 11-pluto-title
Pluto.

## 11-pluto-fact
Pluto has not finished one orbit since it was found in 1930. Its first lap ends in 2178. In 2015, New Horizons found a heart on it: a plain of frozen nitrogen about 1,000 kilometres wide.

## 12-orion-title
Orion. The hunter.

## 12-orion-fact
Betelgeuse, the red shoulder, is so big that in the Sun's place it would swallow every planet out to Mars. In 2019, it suddenly lost nearly two-thirds of its light. It had coughed out a cloud of dust.

## 13-orion-3d-title
Orion falls apart.

## 13-orion-3d-fact
These are the same stars, seen from the side. They only line up from Earth: they are 26 to 1,977 light-years away. From almost anywhere else in space, there is no hunter.

## 14-sirius-title
Sirius, the Dog Star.

## 14-sirius-fact
Sirius is the brightest star in the night sky, just 8.6 light-years away. It has a hidden partner, Sirius B: the burnt-out core of a star, as heavy as the Sun but squeezed to the size of Earth. A teaspoon of it would weigh about as much as a bus.

## 15-big-dipper-title
The Big Dipper is not a constellation.

## 15-big-dipper-fact
It is seven stars inside Ursa Major, the great bear. Five of them were born together, and still travel through space as a family. The other two are going their own way. In about 100,000 years, the Dipper will look quite different.

## 16-crux-title
Crux. The Southern Cross.

## 16-crux-fact
The smallest of all 88 constellations is on five national flags: Australia, Brazil, New Zealand, Papua New Guinea and Samoa. From most of the United States and Europe, it never rises.

## 17-polaris-title
Polaris, the North Star.

## 17-polaris-fact
Polaris is only about the 48th brightest star. It matters because Earth's axis points at it, and the axis slowly wobbles like a spinning top, once every 26,000 years. In about 12,000 years, Vega will be the North Star.

## 18-andromeda-title
A whole galaxy, by eye.

## 18-andromeda-fact
In Andromeda is a faint smudge you can see without a telescope: the Andromeda Galaxy. About a trillion stars, two and a half million light-years away. The light reaching you tonight left it before our species existed.

## 19-zoom-out-title
All of this is our back yard.

## 19-zoom-out-fact
Every star here is within about 3,200 light-years of us. The Milky Way is about 100,000 light-years across, home to 100 to 400 billion stars. Shrink it to a dinner plate, and everything in this sky fits in a bubble about the size of a marble.

## 20-outro-title
That's the show. Now you drive.

## 20-outro-fact
Drag to look around, pick anything from the list, or press Play to run time. The planets are where they really are today.

## station-title
The International Space Station.

## station-fact
People have lived up here without a break since November 2000. It goes round the Earth every 93 minutes, at about 28,000 kilometres an hour, so the crew see about sixteen sunrises a day.
