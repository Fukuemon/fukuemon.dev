import { captureConfig } from "@fukuemon/e2e/config";
import base from "./playwright.config";

export default captureConfig(base, "tests/evidence");
