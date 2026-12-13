import React from 'react';
import { View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette } from '../theme';
import { T } from './ui';
import { passwordChecks, PW_RULE_TEXT, PwRule } from '../lib/auth';

/** Live checklist under a new-password field. */
export function PasswordRules({ pw, ar }: { pw: string; ar: boolean }) {
  const c = passwordChecks(pw);
  return (
    <View style={{ gap: 4 }} accessibilityLabel={ar ? 'شروط كلمة المرور' : 'Password requirements'}>
      {(Object.keys(c) as PwRule[]).map((k) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Feather name={c[k] ? 'check-circle' : 'circle'} size={13} color={c[k] ? palette.sage : 'rgba(61,52,39,0.35)'} />
          <T v="small" c={c[k] ? '#2F7F69' : 'rgba(61,52,39,0.6)'}>{ar ? PW_RULE_TEXT[k].ar : PW_RULE_TEXT[k].en}</T>
        </View>
      ))}
    </View>
  );
}
