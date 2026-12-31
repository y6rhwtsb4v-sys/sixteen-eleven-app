// Test-only bundle: exposes the reading and calculation functions.
import { createReader, hasSimd } from './reader.js';
import { decodeImage, evidenceCrop, prep, baseScale, sizeOf } from './image.js';
import { parseFitness } from './parse-fitness.js';
import { parseLabel } from './parse-label.js';
import { readBarcodes, lookupBarcode, checkDigitOk } from './barcode.js';
import * as calc from './calc.js';
window.CT = { createReader, hasSimd, decodeImage, evidenceCrop, prep, baseScale, sizeOf, parseFitness, parseLabel, readBarcodes, lookupBarcode, checkDigitOk, calc };
