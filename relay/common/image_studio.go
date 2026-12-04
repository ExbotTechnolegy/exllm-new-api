package common

import (
	"context"

	"github.com/gin-gonic/gin"
)

type imageStudioKey struct{}

// ImageStudioCharge is set only by the authenticated browser generation route.
type ImageStudioCharge struct {
	Free     bool
	MaxQuota int
}

func WithImageStudioCharge(ctx context.Context, charge ImageStudioCharge) context.Context {
	return context.WithValue(ctx, imageStudioKey{}, &charge)
}

func ImageStudioChargeFor(c *gin.Context) *ImageStudioCharge {
	charge, _ := c.Request.Context().Value(imageStudioKey{}).(*ImageStudioCharge)
	return charge
}
