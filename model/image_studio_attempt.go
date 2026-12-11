package model

import (
	"context"
	"errors"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const ImageStudioFreeDailyLimit = 5

const imageStudioLease = 3 * time.Minute
const imageStudioLogDays = 7

var imageStudioDayZone = time.FixedZone("UTC+8", 8*60*60)

const (
	studioPending = "pending"
	studioSuccess = "success"
	studioFailed  = "failed"
)

var errImageStudioFreeExhausted = errors.New("image studio free allowance exhausted")

// ImageStudioAttempt stores generation metadata and allowance accounting.
// The lifetime of the image and prompt is limited to the HTTP request.
type ImageStudioAttempt struct {
	UserID     int       `gorm:"primaryKey;autoIncrement:false;index:idx_studio_daily,priority:1"`
	ID         string    `gorm:"size:36;primaryKey"`
	Day        string    `gorm:"size:10;not null;index:idx_studio_daily,priority:2"`
	Free       bool      `gorm:"not null"`
	State      string    `gorm:"size:8;not null"`
	LeaseUntil int64     `gorm:"not null"`
	ModelName  string    `gorm:"size:255;not null;default:''"`
	Quote      int       `gorm:"not null;default:0"`
	FinishedAt int64     `gorm:"not null;default:0"`
	Start      time.Time `gorm:"-"`
}

func imageStudioDay(now time.Time) string {
	return now.In(imageStudioDayZone).Format("2006-01-02")
}

func imageStudioLogCutoff(now time.Time) string {
	return imageStudioDay(now.In(imageStudioDayZone).AddDate(0, 0, 1-imageStudioLogDays))
}

func imageStudioUsed(db *gorm.DB, userID int, day string, now time.Time) (int, error) {
	var used int64
	err := db.Model(&ImageStudioAttempt{}).
		Where("user_id = ? AND day = ? AND free = ?", userID, day, true).
		Where("state = ? OR (state = ? AND lease_until > ?)", studioSuccess, studioPending, now.Unix()).
		Count(&used).Error
	return int(used), err
}

func ImageStudioRemaining(ctx context.Context, userID int, now time.Time) (int, error) {
	used, err := imageStudioUsed(DB.WithContext(ctx), userID, imageStudioDay(now), now)
	return max(0, ImageStudioFreeDailyLimit-used), err
}

type ImageStudioReservation int

const (
	ImageStudioReserved ImageStudioReservation = iota
	ImageStudioDuplicate
	ImageStudioFreeExhausted
)

func (a ImageStudioAttempt) Reserve(ctx context.Context) (ImageStudioReservation, error) {
	a.Day, a.State = imageStudioDay(a.Start), studioPending
	a.LeaseUntil = a.Start.Add(imageStudioLease).Unix()
	result := ImageStudioReserved
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Lock before inserting on row-locking engines. On SQLite the first
		// insert itself takes the write lock, before any read.
		if tx.Dialector.Name() != "sqlite" {
			var user User
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").First(&user, a.UserID).Error; err != nil {
				return err
			}
		}
		created := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&a)
		if created.Error != nil {
			return created.Error
		}
		if created.RowsAffected == 0 {
			result = ImageStudioDuplicate
			return nil
		}
		if a.Free {
			used, err := imageStudioUsed(tx, a.UserID, a.Day, a.Start)
			if err != nil {
				return err
			}
			if used > ImageStudioFreeDailyLimit {
				return errImageStudioFreeExhausted
			}
		}
		return tx.Where("user_id = ? AND day < ?", a.UserID, imageStudioLogCutoff(a.Start)).
			Delete(&ImageStudioAttempt{}).Error
	})
	if errors.Is(err, errImageStudioFreeExhausted) {
		return ImageStudioFreeExhausted, nil
	}
	return result, err
}

func (a ImageStudioAttempt) Finish(ctx context.Context, success bool, now time.Time) (bool, error) {
	query := DB.WithContext(ctx).Model(&ImageStudioAttempt{}).
		Where("user_id = ? AND id = ? AND state = ?", a.UserID, a.ID, studioPending)
	state := studioFailed
	if success {
		state = studioSuccess
		if a.Free {
			query = query.Where("lease_until > ?", now.Unix())
		}
	}
	result := query.Updates(map[string]any{"state": state, "finished_at": now.Unix()})
	return result.RowsAffected == 1, result.Error
}

type ImageStudioLog struct {
	ID       string `json:"id"`
	Model    string `json:"model"`
	Start    int64  `json:"started_at"`
	Duration *int64 `json:"duration"`
	Status   string `json:"status"`
	Quote    *int   `json:"quote"`
}

func ListImageStudioLogs(ctx context.Context, userID int, now time.Time, id string, page *common.PageInfo) error {
	query := DB.WithContext(ctx).Model(&ImageStudioAttempt{}).
		Where("user_id = ? AND day >= ?", userID, imageStudioLogCutoff(now))
	if id != "" {
		query = query.Where("id = ?", id)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return err
	}
	var attempts []ImageStudioAttempt
	if err := query.Order("lease_until DESC, id DESC").Offset(page.GetStartIdx()).Limit(page.GetPageSize()).Find(&attempts).Error; err != nil {
		return err
	}
	items := make([]ImageStudioLog, 0, len(attempts))
	for _, a := range attempts {
		start := a.LeaseUntil - int64(imageStudioLease/time.Second)
		item := ImageStudioLog{ID: a.ID, Model: a.ModelName, Start: start, Status: a.State}
		if a.State == studioPending && a.LeaseUntil <= now.Unix() {
			item.Status = studioFailed
		}
		if a.FinishedAt >= start {
			duration := a.FinishedAt - start
			item.Duration = &duration
		}
		if a.ModelName != "" || a.Free {
			item.Quote = &a.Quote
		}
		items = append(items, item)
	}
	page.SetTotal(int(total))
	page.SetItems(items)
	return nil
}
