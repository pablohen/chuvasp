/**
 * These send metres, not the centimetres of every other station. Paiva Castro
 * (33578) and Águas Claras (33580) give the height above sea level (744.78);
 * tunnel T5 (33577, 1.07) and the Bernardo Figueiredo dam (35760, 0.80) use a
 * local mark. All are ANA's, whose other low values are whole centimetres.
 */
export const IN_METRES = new Set(["33577", "33578", "33580", "35760"]);
