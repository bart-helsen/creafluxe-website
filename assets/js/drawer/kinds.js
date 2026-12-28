// What can go in a drawer.  Add a kind here and it shows up in the list on the page; nothing else to change.
//
//   length   longest piece that has to lie in the box (mm); the customer can change it
//   across   inside size over the short side of the box: [smallest, comfortable, largest] (mm)
//   along    only for kinds without a length: the same three numbers for the other side
//   family   kinds of one family get boxes of the same length, side by side
//   front    how much it belongs at the front of the drawer (10 = most used)
//   glyph    picture in the drawing: fork, knife, spoon, ladle, chef, scissors, pen, brush, driver, dots or none
// The lengths are ordinary household sizes, chosen as a starting point: the page asks to check them.
var LADE_KINDS = (function () {
  var kinds = {
    vork:         { label: "Vorken", group: "Bestek", length: 210, across: [55, 75, 105], family: "tafel", front: 10, glyph: "fork" },
    mes:          { label: "Messen", group: "Bestek", length: 240, across: [55, 75, 105], family: "tafel", front: 10, glyph: "knife" },
    lepel:        { label: "Lepels", group: "Bestek", length: 210, across: [55, 75, 105], family: "tafel", front: 10, glyph: "spoon" },
    dessertvork:  { label: "Dessertvorken", group: "Bestek", length: 185, across: [50, 65, 95], family: "dessert", front: 8, glyph: "fork" },
    dessertmes:   { label: "Dessertmessen", group: "Bestek", length: 210, across: [50, 65, 95], family: "dessert", front: 8, glyph: "knife" },
    dessertlepel: { label: "Dessertlepels", group: "Bestek", length: 185, across: [50, 65, 95], family: "dessert", front: 8, glyph: "spoon" },
    koffielepel:  { label: "Koffielepels", group: "Bestek", length: 140, across: [50, 60, 90], family: "koffie", front: 7, glyph: "spoon" },
    taartvork:    { label: "Taartvorkjes", group: "Bestek", length: 150, across: [50, 60, 90], family: "koffie", front: 7, glyph: "fork" },

    kooklepel:    { label: "Kooklepels en spatels", group: "Keuken", length: 340, across: [75, 105, 160], family: "kook", front: 5, glyph: "ladle" },
    garde:        { label: "Garde en tang", group: "Keuken", length: 300, across: [75, 95, 140], family: "kook", front: 5, glyph: "ladle" },
    serveer:      { label: "Serveerbestek", group: "Keuken", length: 260, across: [60, 80, 120], family: "serveer", front: 6, glyph: "spoon" },
    koksmes:      { label: "Koksmessen", group: "Keuken", length: 340, across: [70, 90, 130], family: "kook", front: 5, glyph: "chef" },
    keukenschaar: { label: "Keukenschaar", group: "Keuken", length: 220, across: [80, 95, 130], family: "klein", front: 4, glyph: "scissors" },
    dunschiller:  { label: "Dunschiller en openers", group: "Keuken", length: 190, across: [65, 85, 130], family: "klein", front: 4, glyph: "none" },

    pen:          { label: "Pennen en potloden", group: "Bureau", length: 180, across: [50, 75, 110], family: "schrijf", front: 9, glyph: "pen" },
    stift:        { label: "Stiften", group: "Bureau", length: 160, across: [50, 75, 110], family: "schrijf", front: 8, glyph: "pen" },
    schaar:       { label: "Schaar", group: "Bureau", length: 220, across: [75, 90, 120], family: "schaar", front: 6, glyph: "scissors" },
    lat:          { label: "Lat", group: "Bureau", length: 310, across: [40, 50, 80], family: "lat", front: 3, glyph: "none" },
    klein:        { label: "Paperclips en nietjes", group: "Bureau", across: [50, 75, 120], along: [50, 75, 120], family: "", front: 5, glyph: "dots" },

    borstel:      { label: "Haarborstel en kam", group: "Badkamer", length: 240, across: [75, 95, 130], family: "haar", front: 7, glyph: "brush" },
    kwast:        { label: "Make-upkwasten", group: "Badkamer", length: 200, across: [55, 75, 110], family: "kwast", front: 8, glyph: "brush" },
    tube:         { label: "Tubes en tandpasta", group: "Badkamer", length: 190, across: [60, 80, 120], family: "tube", front: 6, glyph: "none" },
    makeup:       { label: "Make-up", group: "Badkamer", across: [70, 110, 180], along: [70, 130, 220], family: "", front: 8, glyph: "dots" },

    garen:        { label: "Garen en knopen", group: "Hobby", across: [70, 110, 180], along: [70, 130, 220], family: "", front: 7, glyph: "dots" },
    naaischaar:   { label: "Naaischaar", group: "Hobby", length: 240, across: [80, 95, 130], family: "schaar", front: 6, glyph: "scissors" },
    draaier:      { label: "Schroevendraaiers", group: "Hobby", length: 260, across: [70, 95, 150], family: "gereedschap", front: 7, glyph: "driver" },
    tang:         { label: "Tangen", group: "Hobby", length: 220, across: [75, 100, 150], family: "gereedschap", front: 6, glyph: "scissors" },

    los:          { label: "Losse spullen", group: "Algemeen", across: [70, 110, 190], along: [70, 140, 240], family: "", front: 2, glyph: "none" },
    gelijk:       { label: "Gelijke bakjes", group: "Algemeen", across: [40, 100, 270], along: [40, 100, 270], family: "", front: 4, glyph: "none" },
    eigen:        { label: "Eigen maat", group: "Algemeen", exact: [100, 150], family: "", front: 4, glyph: "none" }
  };
  // Starting points: [kind, number of boxes]
  var templates = {
    bestek:   { label: "Bestek", hint: "tafel, dessert en koffie", items: [["vork", 1], ["mes", 1], ["lepel", 1], ["dessertvork", 1], ["dessertmes", 1], ["dessertlepel", 1], ["koffielepel", 1]] },
    keuken:   { label: "Bestek + keukengerei", hint: "ook lange kooklepels", items: [["vork", 1], ["mes", 1], ["lepel", 1], ["dessertvork", 1], ["dessertmes", 1], ["koffielepel", 1], ["kooklepel", 1]] },
    gerei:    { label: "Keukengerei", hint: "spatels, messen, schaar", items: [["kooklepel", 1], ["garde", 1], ["koksmes", 1], ["keukenschaar", 1], ["dunschiller", 1]] },
    bureau:   { label: "Bureau", hint: "pennen, schaar, clips", items: [["pen", 1], ["stift", 1], ["schaar", 1], ["lat", 1], ["klein", 2], ["los", 1]] },
    badkamer: { label: "Badkamer", hint: "make-up, borstels, tubes", items: [["kwast", 1], ["borstel", 1], ["tube", 1], ["makeup", 2], ["los", 1]] },
    hobby:    { label: "Hobby", hint: "naaigerei en gereedschap", items: [["garen", 2], ["naaischaar", 1], ["draaier", 1], ["klein", 2]] },
    gelijk:   { label: "Gelijke bakjes", hint: "kies gewoon een aantal", items: [["gelijk", 6]] },
    leeg:     { label: "Leeg beginnen", hint: "zelf alles kiezen", items: [] }
  };
  return { kinds: kinds, templates: templates };
})();
if (typeof module === "object" && module.exports) module.exports = LADE_KINDS;
