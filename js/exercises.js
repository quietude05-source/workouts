/*
 * Built-in exercise and activity dictionary.
 * Each line: Name | category | muscle groups | aliases (nicknames, plurals, typos).
 * Categories: strength, cardio, outdoor, mobility, sport.
 * Matching is case-insensitive and also tolerates a trailing "s" and one-letter typos.
 */
(function (DB) {
  const RAW = `
Bench Press|strength|chest,triceps,shoulders|bench,flat bench,barbell bench,bp,bench press
Incline Bench Press|strength|chest,shoulders,triceps|incline bench,incline press,incline barbell
Incline Dumbbell Press|strength|chest,shoulders,triceps|incline db,incline db press,incline dumbbell,incline dumbbell press
Decline Bench Press|strength|chest,triceps|decline bench,decline press
Dumbbell Bench Press|strength|chest,triceps,shoulders|db bench,dumbbell bench,db press,dumbbell press,db chest press
Chest Fly|strength|chest|fly,flys,flyes,chest fly,db fly,dumbbell fly,pec fly,pec deck,cable fly,cable crossover
Push-up|strength|chest,triceps,core|pushup,push up,press up,pressup,push-ups
Dip|strength|chest,triceps|dips,tricep dip,triceps dip,chest dip
Overhead Press|strength|shoulders,triceps|ohp,overhead press,military press,shoulder press,standing press,press overhead
Dumbbell Shoulder Press|strength|shoulders,triceps|db shoulder press,dumbbell shoulder press,seated db press,arnold press
Lateral Raise|strength|shoulders|lateral raise,side raise,lat raise,lateral raises,side lateral
Front Raise|strength|shoulders|front raise
Rear Delt Fly|strength|shoulders,back|rear delt,rear delt fly,reverse fly,face pull,face pulls
Upright Row|strength|shoulders,back|upright row
Shrug|strength|back|shrug,shrugs,barbell shrug,db shrug
Squat|strength|legs,glutes,core|squat,squats,back squat,barbell squat,sqaut,squt
Front Squat|strength|legs,glutes,core|front squat
Goblet Squat|strength|legs,glutes|goblet squat,goblet
Bulgarian Split Squat|strength|legs,glutes|bulgarian,bulgarian split squat,split squat,bss
Lunge|strength|legs,glutes|lunge,lunges,walking lunge,walking lunges,reverse lunge
Leg Press|strength|legs,glutes|leg press
Leg Extension|strength|legs|leg extension,leg ext,quad extension
Leg Curl|strength|legs|leg curl,hamstring curl,lying leg curl,seated leg curl
Calf Raise|strength|legs|calf raise,calf raises,calves
Hip Thrust|strength|glutes,legs|hip thrust,hip thrusts,glute bridge,bridge
Deadlift|strength|back,legs,glutes|deadlift,deadlifts,dl,deadlfit,conventional deadlift
Romanian Deadlift|strength|legs,glutes,back|rdl,romanian deadlift,romanian,stiff leg deadlift,sldl
Sumo Deadlift|strength|legs,glutes,back|sumo,sumo deadlift
Pull-up|strength|back,biceps|pullup,pull up,pullups,pull-ups,chinup,chin up,chin-up,chins
Lat Pulldown|strength|back,biceps|lat pulldown,pulldown,pull down,lat pull
Barbell Row|strength|back,biceps|row,rows,barbell row,bent over row,bent-over row,bb row,pendlay row
Dumbbell Row|strength|back,biceps|db row,dumbbell row,one arm row,single arm row
Seated Cable Row|strength|back,biceps|cable row,seated row,seated cable row
T-Bar Row|strength|back|t bar,t-bar,t bar row
Bicep Curl|strength|biceps|curl,curls,bicep curl,biceps curl,db curl,barbell curl,ez curl,ez bar curl
Hammer Curl|strength|biceps|hammer curl,hammer curls,hammers
Preacher Curl|strength|biceps|preacher,preacher curl
Tricep Pushdown|strength|triceps|pushdown,pushdowns,tricep pushdown,triceps pushdown,rope pushdown
Skull Crusher|strength|triceps|skull crusher,skullcrusher,skull crushers
Overhead Tricep Extension|strength|triceps|tricep extension,triceps extension,overhead extension
Close Grip Bench|strength|triceps,chest|close grip bench,cgbp,close grip
Kettlebell Swing|strength|glutes,legs,core|kb swing,kettlebell swing,swings,kettlebell swings
Clean|strength|legs,back,shoulders|clean,power clean,hang clean
Snatch|strength|legs,back,shoulders|snatch,power snatch
Thruster|strength|legs,shoulders|thruster,thrusters
Farmer Carry|strength|back,core|farmer carry,farmers walk,farmer walk,farmers carry
Plank|strength|core|plank,planks,side plank
Crunch|strength|core|crunch,crunches,sit up,situp,sit-up,sit ups,situps,abs
Leg Raise|strength|core|leg raise,leg raises,hanging leg raise,knee raise
Russian Twist|strength|core|russian twist,russian twists
Ab Wheel|strength|core|ab wheel,ab rollout,rollout
Burpee|cardio|full body|burpee,burpees
Mountain Climber|cardio|core|mountain climber,mountain climbers
Jump Rope|cardio|legs|jump rope,skipping,skip rope,jumprope
HIIT|cardio|full body|hiit,interval training,tabata,circuit,circuits,crossfit,wod
Rowing|cardio|back,legs|rowing,row machine,rower,erg,ergo
Elliptical|cardio|legs|elliptical,cross trainer,crosstrainer
Stair Climber|cardio|legs|stairs,stair climber,stairmaster,stair master,step machine
Treadmill|cardio|legs|treadmill,treadmill run
Spin Class|cardio|legs|spin,spinning,spin class,stationary bike,exercise bike,peloton
Swim|cardio|full body|swim,swam,swimming,laps,pool
Aerobics|cardio|full body|aerobics,zumba,dance class,step aerobics
Boxing Workout|cardio|full body|boxing class,bag work,heavy bag,shadow boxing,kickboxing
Run|outdoor|legs|run,ran,running,jog,jogged,jogging,runs,sprint,sprints,half marathon,marathon,parkrun
Walk|outdoor|legs|walk,walked,walking,stroll,steps
Hike|outdoor|legs|hike,hiked,hiking,trek,trekking
Cycling|outdoor|legs|cycling,cycle,cycled,bike,biked,biking,bike ride,ride,rode
Trail Run|outdoor|legs|trail run,trail running,trail
Climbing|sport|back,arms|climbing,bouldering,climb,climbed,boulder
Yoga|mobility|full body|yoga,vinyasa,hatha,yin yoga,power yoga,ashtanga
Pilates|mobility|core|pilates,reformer
Stretching|mobility|full body|stretch,stretching,stretched,mobility,flexibility,cooldown,cool down
Foam Rolling|mobility|full body|foam roll,foam rolling,foam roller
Meditation|mobility|mind|meditation,meditate,breathwork
Football|sport|legs|football,soccer,futsal,five a side,5 a side
Basketball|sport|legs|basketball,hoops,bball
Cricket|sport|full body|cricket,nets
Badminton|sport|full body|badminton
Tennis|sport|full body|tennis
Table Tennis|sport|arms|table tennis,ping pong,tt
Squash|sport|full body|squash game,squash match
Volleyball|sport|full body|volleyball
Pickleball|sport|full body|pickleball
Padel|sport|full body|padel
Martial Arts|sport|full body|martial arts,karate,taekwondo,judo,bjj,jiu jitsu,muay thai,mma,sparring,boxing
Dance|sport|full body|dance,dancing,salsa,hip hop
Golf|sport|full body|golf
Skating|sport|legs|skating,skate,rollerblading,ice skating
Surfing|sport|full body|surf,surfing
Kabaddi|sport|full body|kabaddi
Rest Day|rest||rest,rest day,day off,off day
`;

  const GLYPH_BY_CATEGORY = {
    strength: 'dumbbell', cardio: 'pulse', outdoor: 'shoe',
    mobility: 'lotus', sport: 'ball', rest: 'moon'
  };
  const GLYPH_OVERRIDE = { Cycling: 'bike', 'Spin Class': 'bike', Swim: 'wave', Rowing: 'wave' };

  function slug(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  }

  const builtIn = RAW.trim().split('\n').map((line) => {
    const [name, category, muscles, aliases] = line.split('|');
    return {
      id: slug(name),
      name,
      category,
      muscles: muscles ? muscles.split(',') : [],
      aliases: aliases ? aliases.split(',').map((a) => a.trim().toLowerCase()) : [],
      builtIn: true
    };
  });

  DB.exercises = {
    builtIn,
    slug,
    CATEGORIES: ['strength', 'cardio', 'outdoor', 'mobility', 'sport'],
    CATEGORY_LABEL: {
      strength: 'Strength', cardio: 'Cardio', outdoor: 'Outdoor',
      mobility: 'Mobility', sport: 'Sport', rest: 'Rest'
    },
    glyphFor(exercise) {
      if (!exercise) return 'pulse';
      return GLYPH_OVERRIDE[exercise.name] || GLYPH_BY_CATEGORY[exercise.category] || 'pulse';
    },
    /** True when items of this category carry distance/time rather than sets. */
    isDistanceCategory(category) {
      return category === 'cardio' || category === 'outdoor';
    }
  };
})(globalThis.DB = globalThis.DB || {});
