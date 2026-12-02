package stats

import (
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/xuri/excelize/v2"
)

type workbookStyles struct{ header, alternate, total, subtotal int }

func newWorkbookStyles(f *excelize.File) (workbookStyles, error) {
	var styles workbookStyles
	for _, item := range []struct {
		id         *int
		fill, text string
		bold       bool
	}{
		{&styles.header, "0061AF", "FFFFFF", true}, {&styles.alternate, "F2F8FC", "0E1D19", false},
		{&styles.total, "0061AF", "FFFFFF", true}, {&styles.subtotal, "D9EDF8", "123A55", true},
	} {
		id, err := f.NewStyle(&excelize.Style{
			Fill:      excelize.Fill{Type: "pattern", Color: []string{item.fill}, Pattern: 1},
			Font:      &excelize.Font{Family: "Aptos", Color: item.text, Bold: item.bold, Size: 11},
			Alignment: &excelize.Alignment{Vertical: "center", WrapText: true},
		})
		if err != nil {
			return styles, err
		}
		*item.id = id
	}
	return styles, nil
}

func (styles workbookStyles) apply(f *excelize.File, s sheet) error {
	visible := false
	if err := f.SetSheetView(s.name, 0, &excelize.ViewOptions{ShowGridLines: &visible}); err != nil {
		return err
	}
	if len(s.rows) == 0 {
		return nil
	}
	widths := make([]int, len(s.rows[0]))
	for i, row := range s.rows {
		if len(row) == 0 {
			continue
		}
		for j, v := range row {
			if j < len(widths) {
				widths[j] = max(widths[j], utf8.RuneCountInString(fmt.Sprint(v)))
			}
		}
		end, err := excelize.CoordinatesToCellName(len(row), i+1)
		if err != nil {
			return err
		}
		style, height := styles.alternate, 21.0
		switch {
		case i == 0 || len(s.rows[i-1]) == 0:
			style, height = styles.header, 30
		case s.name == sheetDays && row[0] == "Tổng":
			style, height = styles.subtotal, 25
			if row[1] == "" {
				style = styles.total
			}
		case i%2 == 1:
			style = 0
		}
		if style != 0 {
			if err := f.SetCellStyle(s.name, fmt.Sprintf("A%d", i+1), end, style); err != nil {
				return err
			}
		}
		if s.name == "Góp ý của quán" && i > 0 {
			height = 21 * float64(1+utf8.RuneCountInString(fmt.Sprint(row[2]))/70)
		}
		if err := f.SetRowHeight(s.name, i+1, height); err != nil {
			return err
		}
	}
	for i, n := range widths {
		col, err := excelize.ColumnNumberToName(i + 1)
		if err != nil {
			return err
		}
		width := float64(min(max(n+4, 15), 58))
		if s.name == sheetCharts {
			width = 16
		}
		if s.name == "Góp ý của quán" && i == 2 {
			width = 76
		}
		if err := f.SetColWidth(s.name, col, col, width); err != nil {
			return err
		}
	}
	if s.name == sheetDays {
		end, err := excelize.CoordinatesToCellName(len(widths), len(s.rows))
		if err != nil {
			return err
		}
		if err := f.AutoFilter(s.name, "A1:"+end, nil); err != nil {
			return err
		}
		return f.SetPanes(s.name, &excelize.Panes{Freeze: true, XSplit: 2, YSplit: 1, TopLeftCell: "C2", ActivePane: "bottomRight"})
	}
	if strings.HasPrefix(s.name, "Theo ") || s.name == sheetDishes {
		return f.SetPanes(s.name, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})
	}
	return nil
}
