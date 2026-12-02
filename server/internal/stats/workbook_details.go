package stats

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/xuri/excelize/v2"

	"github.com/kl3inIT/second-bite/server/internal/order"
	"github.com/kl3inIT/second-bite/server/internal/seller"
)

type workbookDetails struct {
	previous Report
	reviews  order.ReviewPage
	feedback []seller.Feedback
}

func (s *Service) workbookDetails(ctx context.Context, f ReportFilter) (workbookDetails, error) {
	days := int(f.Until.Sub(f.Since)/(24*time.Hour)) + 1

	previous, err := s.Report(ctx, ReportFilter{
		Since: f.Since.AddDate(0, 0, -days), Until: f.Since.AddDate(0, 0, -1), SellerID: f.SellerID, Clock: f.Clock,
	})
	if err != nil {
		return workbookDetails{}, err
	}

	since := time.Date(f.Since.Year(), f.Since.Month(), f.Since.Day(), 0, 0, 0, 0, vietnam)
	until := since.AddDate(0, 0, days)

	id := uuid.Nil
	if f.SellerID != nil {
		id = *f.SellerID
	}

	reviews, err := s.orders.ListReviewsForAdmins(ctx, order.ReviewFilter{SellerID: id, ReviewedSince: &since, ReviewedUntil: &until, Page: 1, Size: 1})
	if err != nil {
		return workbookDetails{}, err
	}

	feedback, err := s.sellers.FeedbackForAdmins(ctx, seller.FeedbackFilter{SellerID: id, Since: since, Until: until})

	return workbookDetails{previous: previous, reviews: reviews, feedback: feedback}, err
}

func workbookExtraSheets(r Report, a Analysis, d workbookDetails) []sheet {
	c := r.Totals

	return []sheet{
		{sheetCharts, dailyWorkbookRows(r)},
		{"Tác động", [][]any{
			{"Chỉ số", "Giá trị"},
			{"Thực phẩm được cứu (kg)", float64(c.GramsCollected) / 1000},
			{"Phần có ghi cân nặng", c.UnitsWeighed},
			{"Tổng phần đã lấy", c.UnitsCollected},
			{"Giá gốc phần đã lấy (đồng)", c.OriginalVND},
			{"Khách tiết kiệm (đồng)", savedVND(c)},
			{"Bù giảm giá (đồng)", c.DiscountVND},
			{"Đơn dùng mã giảm giá", c.DiscountOrders},
		}},
		{"Khách hàng", customerWorkbookRows(r, a)},
		{"Thời gian", timeWorkbookRows(a)},
		{"Chất lượng", qualityWorkbookRows(a, d.reviews)},
		{"Góp ý của quán", feedbackWorkbookRows(d.feedback)},
	}
}

func comparisonRows(r, previous Report) [][]any {
	label := func(s, u time.Time) string {
		if s.Equal(u) {
			return s.Format("02/01/2006")
		}

		return s.Format("02/01/2006") + " – " + u.Format("02/01/2006")
	}
	rows := [][]any{{"Chỉ số", label(previous.Since, previous.Until), label(r.Since, r.Until), "Chênh lệch"}}
	p, c := previous.Totals, r.Totals

	return append(rows, []any{wordNewAccounts, p.NewAccounts, c.NewAccounts, c.NewAccounts - p.NewAccounts},
		[]any{wordHeld, p.Held, c.Held, c.Held - p.Held}, []any{wordPeople, p.People, c.People, c.People - p.People})
}

func customerWorkbookRows(r Report, a Analysis) [][]any {
	c := r.Totals

	rows := [][]any{
		{"Chỉ số", "Giá trị"},
		{wordPeople, c.People},
		{wordHeld, c.Held},
		{wordCollected, c.Collected},
		{"Khách tự xác nhận đã nhận món", c.CollectedByCustomer},
		{"Đơn giữ trên 100 người", share(c.Held, c.People)},
		{"Tỉ lệ lấy (%)", share(c.Collected, c.Held)},
		{wordNewAccounts, c.NewAccounts},
		{wordNewCustomers, c.NewCustomers},
		{"Tổng tài khoản", r.Accounts},
		{"Khách nhận đơn", r.Customers},
		{"Khách mua lại", r.Returning},
		{"Tỉ lệ mua lại (%)", share(r.Returning, r.Customers)},
	}
	if c.Collected > 0 {
		rows = append(rows, []any{"Khách trả trung bình mỗi đơn (đồng)", float64(c.CollectedVND) / float64(c.Collected)},
			[]any{"Số phần trung bình mỗi đơn", float64(c.UnitsCollected) / float64(c.Collected)})
	}

	rows = append(rows, []any{}, []any{"Số lần nhận đơn", "Khách"}, []any{"1 lần", a.Orders.Visits[1]},
		[]any{"2 lần", a.Orders.Visits[2]}, []any{"3 lần trở lên", a.Orders.Visits[3]},
		[]any{}, []any{"Nguồn truy cập", "Lượt mở"})
	for _, source := range a.Sources {
		name := source.Source
		switch name {
		case "":
			name = "Vào thẳng / khác"
		case "qr":
			name = "QR tại quầy"
		}

		rows = append(rows, []any{name, source.Views})
	}

	return rows
}

func timeWorkbookRows(a Analysis) [][]any {
	hours := [24]int{}
	for _, slot := range a.Orders.Slots {
		hours[slot.Hour] += slot.Collected
	}

	rows := [][]any{{"Giờ khách đến lấy", wordCollected}}

	for hour, count := range hours {
		if count > 0 {
			rows = append(rows, []any{fmt.Sprintf("%02d:00", hour), count})
		}
	}

	sell, lead := a.SellOut, a.Orders.LeadTimes

	return append(rows, []any{}, []any{"Bài bán hết sau bao lâu", "Số bài"},
		[]any{"Dưới 30 phút", sell.UnderHalfHour}, []any{"30–60 phút", sell.UnderHour}, []any{"1–2 giờ", sell.UnderTwoHours},
		[]any{"Trên 2 giờ", sell.OverTwoHours}, []any{"Không bán hết", sell.NotSoldOut}, []any{"Trung vị (phút)", sell.MedianMinutes},
		[]any{}, []any{"Khách đặt trước giờ nhận bao lâu", "Số đơn"},
		[]any{"Dưới 30 phút", lead.UnderHalfHour}, []any{"30 phút – 1 giờ", lead.UnderHour},
		[]any{"1–3 giờ", lead.UnderThreeHours}, []any{"Trên 3 giờ", lead.OverThreeHours})
}

func qualityWorkbookRows(a Analysis, reviews order.ReviewPage) [][]any {
	average := any("–")
	if reviews.Average != nil {
		average = *reviews.Average
	}

	rows := [][]any{{"Đánh giá", "Giá trị"}, {"Điểm trung bình / 5 sao", average}}
	for i := len(reviews.Counts.Stars) - 1; i >= 0; i-- {
		rows = append(rows, []any{fmt.Sprintf("%d sao", i+1), reviews.Counts.Stars[i]})
	}

	labels := map[string]string{
		"fast_pickup": "Nhận hàng nhanh", "good_quality": "Chất lượng tốt", "good_variety": "Đa dạng món", "fair_portions": "Đủ số lượng",
		"missing_item": "Thiếu món", "wrong_item": "Sai món", "poor_quality": "Món không đạt", "store_closed": "Quán đóng cửa khi đến",
	}

	for _, group := range []struct {
		title  string
		counts map[string]int
	}{{"Khách khen gì", a.Orders.Tags}, {"Phản ánh sau khi nhận", a.Orders.Problems}} {
		rows = append(rows, []any{}, []any{group.title, "Lượt"})
		for _, count := range countsBy(group.counts) {
			label := labels[count.Key]
			if label == "" {
				label = count.Key
			}

			rows = append(rows, []any{label, count.Count})
		}
	}

	return rows
}

func feedbackWorkbookRows(items []seller.Feedback) [][]any {
	rows := [][]any{{wordDay, wordStore, "Nội dung"}}
	for _, item := range items {
		rows = append(rows, []any{item.SentAt.In(vietnam).Format("02/01/2006"), item.SellerName, item.Text})
	}

	return rows
}

func dailyWorkbookRows(r Report) [][]any {
	rows := [][]any{{wordDay, wordHeld, wordCollected, "Phần đã lấy", wordLeftover, wordPeople, wordViews, "Lượt từ QR", wordNewAccounts, wordNewCustomers}}
	days := slices.Clone(r.Days)
	slices.SortFunc(days, func(a, b DayCounts) int { return a.Day.Compare(b.Day) })

	for _, d := range days {
		rows = append(rows, []any{d.Day.Format("02/01/2006"), d.Held, d.Collected, d.UnitsCollected, max(d.UnitsPosted-d.UnitsCollected, 0), d.People, d.Views, d.QRViews, d.NewAccounts, d.NewCustomers})
	}

	if len(days) == 1 {
		rows[0] = append(rows[0], "Sản phẩm", "Số phần")
		rows[1] = append(rows[1], "Phần đã lấy", days[0].UnitsCollected)
		rows = append(rows, []any{nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, wordLeftover, max(days[0].UnitsPosted-days[0].UnitsCollected, 0)})
	}

	return rows
}

func addDailyCharts(f *excelize.File, days int) error {
	if days == 0 {
		return nil
	}

	base := fmt.Sprintf("'%s'!", sheetCharts)
	last := days + 1

	charts := []struct {
		title   string
		kind    excelize.ChartType
		columns string
	}{
		{"Đơn giữ và đơn đã lấy", excelize.Col, "BC"},
		{"Phần đã lấy và phần dư", excelize.Bar, "DE"},
		{wordPeople, excelize.Line, "F"},
		{wordNewAccounts, excelize.Line, "I"},
		{wordViews, excelize.Bar, "G"},
		{wordNewCustomers, excelize.Col, "J"},
	}
	for i, spec := range charts {
		c := excelize.Chart{
			Type: spec.kind, Title: excelize.ChartTitle{Paragraph: []excelize.RichTextRun{{Text: spec.title}}},
			Dimension: excelize.ChartDimension{Width: 550, Height: 290}, Legend: excelize.ChartLegend{Position: "none"},
		}
		if days <= 14 {
			c.PlotArea.ShowVal = true
		}

		if len(spec.columns) > 1 {
			c.Legend.Position = "bottom"
		}

		for j, col := range spec.columns {
			color := []string{workbookBlue, "B35C22"}[j]
			c.Series = append(c.Series, excelize.ChartSeries{
				Name: fmt.Sprintf("%s$%c$1", base, col), Categories: fmt.Sprintf("%s$A$2:$A$%d", base, last),
				Values: fmt.Sprintf("%s$%c$2:$%c$%d", base, col, col, last),
				Fill:   excelize.Fill{Type: workbookPattern, Color: []string{color}, Pattern: 1},
				Line:   excelize.LineOptions{Fill: excelize.Fill{Type: workbookPattern, Color: []string{color}, Pattern: 1}}, Marker: excelize.ChartMarker{Symbol: "circle", Size: 7},
			})
		}

		if days == 1 && i == 1 {
			c.Legend.Position = "none"
			c.Series = c.Series[:1]
			c.Series[0].Categories = base + "$K$2:$K$3"
			c.Series[0].Values = base + "$L$2:$L$3"
			c.Series[0].DataPoint = []excelize.ChartDataPoint{
				{Index: 0, Fill: excelize.Fill{Type: workbookPattern, Color: []string{workbookBlue}, Pattern: 1}},
				{Index: 1, Fill: excelize.Fill{Type: workbookPattern, Color: []string{"B35C22"}, Pattern: 1}},
			}
		}

		pos := fmt.Sprintf("%s%d", []string{"A", "G"}[i%2], max(last, 3)+3+(i/2)*17)
		if err := f.AddChart(sheetCharts, pos, &c); err != nil {
			return fmt.Errorf("adding chart %q: %w", spec.title, err)
		}
	}

	return nil
}
