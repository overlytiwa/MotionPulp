import { registerWebModule, NativeModule } from 'expo';

// MotionPulpExportModule is not available on the web platform.
class MotionPulpExportModule extends NativeModule<{}> {}

export default registerWebModule(MotionPulpExportModule, 'MotionPulpExportModule');
