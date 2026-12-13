// src/components/FilterButton.tsx
// Nút lọc [Filter ▼] nằm ngang hàng với thanh tìm kiếm (bên phải).

import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../presentation/theme/useAppTheme';

interface FilterButtonProps {
  /** Callback khi người dùng bấm nút lọc */
  onPress?: () => void;
  active?: boolean;
}

const FilterButton: React.FC<FilterButtonProps> = ({
  onPress,
  active = false,
}) => {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity
      style={[
        styles.button,
        { backgroundColor: colors.surface, borderColor: colors.border },
        active && styles.activeButton,
      ]}
      activeOpacity={0.7}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={active ? 'Filters active' : 'Filter rooms'}
    >
      <Ionicons
        name="options-outline"
        size={19}
        color={active ? '#2563EB' : colors.secondaryText}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8ECF2',
    borderRadius: 10,
    width: 40,
    height: 40,
    marginLeft: 10,
  },
  activeButton: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
  },
});

export default FilterButton;