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
		{&styles.header, workbookBlue, "FFFFFF", true},
		{&styles.alternate, "F2F8FC", "0E1D19", false},
		{&styles.total, workbookBlue, "FFFFFF", true},
		{&styles.subtotal, "D9EDF8", "123A55", true},
	} {
		id, err := f.NewStyle(&excelize.Style{
			Fill:      excelize.Fill{Type: workbookPattern, Color: []string{item.fill}, Pattern: 1},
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

	if err := styles.applyRows(f, s); err != nil {
		return err
	}

	if err := sizeWorkbookColumns(f, s); err != nil {
		return err
	}

	return setWorkbookPanes(f, s)
}

func (styles workbookStyles) applyRows(f *excelize.File, s sheet) error {
	for i, row := range s.rows {
		if len(row) == 0 {
			continue
		}

		end, err := excelize.CoordinatesToCellName(len(row), i+1)
		if err != nil {
			return err
		}

		style, height := styles.rowStyle(s, i)
		if style != 0 {
			if err := f.SetCellStyle(s.name, fmt.Sprintf("A%d", i+1), end, style); err != nil {
				return err
			}
		}

		if err := f.SetRowHeight(s.name, i+1, height); err != nil {
			return err
		}
	}

	return nil
}

func (styles workbookStyles) rowStyle(s sheet, i int) (int, float64) {
	row := s.rows[i]
	switch {
	case i == 0 || len(s.rows[i-1]) == 0:
		return styles.header, 30
	case s.name == sheetDays && row[0] == "Tổng":
		if row[1] == "" {
			return styles.total, 29
		}

		return styles.subtotal, 25
	}

	height := 21.0
	if s.name == "Góp ý của quán" {
		height *= float64(1 + utf8.RuneCountInString(fmt.Sprint(row[2]))/70)
	}

	if i%2 == 1 {
		return 0, height
	}

	return styles.alternate, height
}

func sizeWorkbookColumns(f *excelize.File, s sheet) error {
	for i := range s.rows[0] {
		col, err := excelize.ColumnNumberToName(i + 1)
		if err != nil {
			return err
		}

		if err := f.SetColWidth(s.name, col, col, workbookColumnWidth(s, i)); err != nil {
			return err
		}
	}

	return nil
}

func workbookColumnWidth(s sheet, i int) float64 {
	switch {
	case s.name == sheetCharts:
		return 16
	case s.name == "Góp ý của quán" && i == 2:
		return 76
	}

	width := 0

	for _, row := range s.rows {
		if i < len(row) {
			width = max(width, utf8.RuneCountInString(fmt.Sprint(row[i])))
		}
	}

	return float64(min(max(width+4, 15), 58))
}

func setWorkbookPanes(f *excelize.File, s sheet) error {
	if s.name == sheetDays {
		end, err := excelize.CoordinatesToCellName(len(s.rows[0]), len(s.rows))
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
