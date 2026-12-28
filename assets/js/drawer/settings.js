// Shared settings of the drawer organizer.  The configurator page AND the Python generator read this one file,
// so the drawing on the screen and the cut files always use the same numbers.
// Between the two JSON markers it must stay plain JSON (double quotes, no comments): the generator parses it.
//
//   drawer_play   free space left in the drawer, in total over the width and over the depth (mm)
//   box_gap       free space between two boxes (mm)
//   top_clear     free space above the boxes when the drawer closes (mm)
//   foot          height of the walls below the floor (mm), at least 2.5
//   min_inner     smallest inside size somebody can drag a box to (mm)
//   plate         plate size of the laser, distance to the edge and between parts (mm)
//   materials     T = real thickness, KERF = width of the cut, FIT = play of the joints for glue (all mm)
//                 tested = the laser settings for cutting are tested;  fit_confirmed = FIT is proven on a real glued box
var LADE_SETTINGS = /*JSON*/{
  "drawer_play": 3,
  "box_gap": 0.5,
  "top_clear": 5,
  "foot": 3,
  "min_inner": 25,
  "default_height": 60,
  "limits": { "w": [150, 1200], "d": [150, 700], "h": [30, 300], "height": [25, 150] },
  "plate": { "w": 600, "h": 300, "margin": 2, "gap": 3 },
  "default_material": "basswood4",
  "materials": {
    "basswood4": { "label": "Multiplex linde 4 mm", "T": 4.1, "T_NAME": 4, "KERF": 0.15, "FIT": 0.15, "tested": true, "fit_confirmed": false },
    "mdf3": { "label": "MDF 3 mm", "T": 3.0, "T_NAME": 3, "KERF": 0.15, "FIT": 0.15, "tested": false, "fit_confirmed": false }
  }
}/*JSON*/;
if (typeof module === "object" && module.exports) module.exports = LADE_SETTINGS;
