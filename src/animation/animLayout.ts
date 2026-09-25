// Layout shared by the animations (all three draw into the same 240x220
// viewBox).

// The bottom strip of the viewBox to keep clear: MainScreen's page dots
// overlay the animation frame there (MainScreen.css .main-screen__dots, 16px
// up from the frame's bottom edge). On the shortest frame, an iPhone SE's
// ~343x166, the viewBox scales to 0.75px per unit, so 34 units leaves a ~10px
// gap above the dots; taller frames scale up and the dots take fewer units.
export const PAGE_DOTS_CLEARANCE_Y = 34;
