const { withAndroidColors, withAndroidColorsNight, withAndroidStyles } = require('expo/config-plugins');

const light = { primary: '#005F91', onPrimary: '#FFFFFF', accent: '#1BAAFF', surface: '#EEF2F9', background: '#F8F9FF', onSurface: '#181C20', secondary: '#C9E6FF', outline: '#414750' };
const dark = { primary: '#91CEFF', onPrimary: '#003351', accent: '#1BAAFF', surface: '#1C2025', background: '#000000', onSurface: '#E0E3E9', secondary: '#004B72', outline: '#C0C7CF' };

function resources(colors, palette) {
  colors.resources.color ??= [];
  for (const [role, color] of Object.entries(palette)) {
    const name = `motionpulp_${role.toLowerCase()}`;
    const entry = colors.resources.color.find(item => item.$.name === name);
    if (entry) entry._ = color;
    else colors.resources.color.push({ $: { name }, _: color });
  }
  return colors;
}

module.exports = function withFixedAndroidPalette(config) {
  config = withAndroidColors(config, result => { result.modResults = resources(result.modResults, light); return result; });
  config = withAndroidColorsNight(config, result => { result.modResults = resources(result.modResults, dark); return result; });
  return withAndroidStyles(config, result => {
    const theme = result.modResults.resources.style.find(style => style.$.name === 'AppTheme');
    if (!theme) throw new Error('The generated Android application theme is missing.');
    const colors = {
      colorPrimary: 'primary',
      colorAccent: 'primary',
      'android:colorAccent': 'primary',
      colorControlActivated: 'primary',
      colorControlNormal: 'outline',
      colorButtonNormal: 'secondary',
      'android:colorBackground': 'background',
      'android:windowBackground': 'background',
      'android:textColorHighlight': 'secondary',
    };
    theme.item ??= [];
    for (const [name, role] of Object.entries(colors)) {
      const entry = theme.item.find(item => item.$.name === name);
      const value = `@color/motionpulp_${role}`;
      if (entry) entry._ = value;
      else theme.item.push({ $: { name }, _: value });
    }
    return result;
  });
};
