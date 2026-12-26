import React from 'react';
import { Switch } from 'react-aria-components';
import { useConfig } from '../context/PebbleConfigContext';
import { Settings } from '../context/types';
import { FormItemLabel } from './FormItem';

export const Toggle: React.FC<{
  label: string;
  description?: string;
  messageKey: keyof Settings;
  invert?: boolean;
}> = ({ label, description, messageKey, invert = false }) => {
  const { settings, updateSetting } = useConfig();
  const raw = !!settings[messageKey];
  const isSelected = invert ? !raw : raw;


  return (
    <Switch
      isSelected={isSelected}
      onChange={(selected) => updateSetting(messageKey, (invert ? !selected : selected) ? 1 : 0)}
      className="halite-item halite-toggle"
    >
      <FormItemLabel label={label} description={description} />
      <div className="halite-switch">
        <div className="halite-switch-thumb" />
      </div>
    </Switch>
  );
};
