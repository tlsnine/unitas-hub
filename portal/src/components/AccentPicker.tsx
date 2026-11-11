import { BgColorsOutlined, CheckOutlined } from '@ant-design/icons'
import { Button, Popover, Tooltip, Typography } from 'antd'
import { useAccent } from '@/theme/ThemeProvider'

const { Text } = Typography

/**
 * Accent picker. Eight swatches in one popover: the current one is ringed and
 * ticked, the rest are one click away. The choice lives in localStorage and is
 * applied through CSS variables plus the antd theme tokens.
 */
export function AccentPicker() {
  const { accent, options, setAccent } = useAccent()

  const content = (
    <div className="accent-picker" role="radiogroup" aria-label="Theme colour">
      <Text type="secondary" className="accent-picker-title">
        Theme colour
      </Text>
      <div className="accent-swatches">
        {options.map((option) => {
          const selected = option.key === accent.key
          return (
            <button
              key={option.key}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={option.label}
              title={option.label}
              className={`accent-swatch${selected ? ' is-selected' : ''}`}
              style={{ background: option.hex }}
              onClick={() => setAccent(option.key)}
            >
              {selected ? <CheckOutlined /> : null}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    <Popover content={content} trigger="click" placement="bottomRight" arrow={false}>
      <Tooltip title={`Theme colour: ${accent.label}`}>
        <Button
          type="text"
          icon={<BgColorsOutlined />}
          aria-label={`Theme colour: ${accent.label}`}
          style={{ color: accent.hex }}
        />
      </Tooltip>
    </Popover>
  )
}
